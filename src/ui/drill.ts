import { INSTRUMENTS, pitchClass, stringNumber } from "../core/instrument";
import type { DrillSettings } from "../core/store";
import type { Page } from "../main";
import { Metronome } from "../drill/metronome";
import { cycleStrings, type DrillItem, stepItems } from "../drill/sequence";
import { type Beat, COUNT_IN, DrillTimeline } from "../drill/timeline";
import { kbd } from "./fmt";
import { ICON, icon } from "./icons";
import { label, t } from "./i18n";
import { type Mark, renderFretboard } from "./fretboard";
import type { GuitarAnswer } from "../audio/guitar-answers";
import { listInputs, openInput } from "../audio/input";
import { createGuitarInput, noteText } from "./guitar-input";
import { ctxToPerfMs } from "../drill/beat-clock";
import { type BeatResult, BeatJudge } from "../drill/beat-judge";
import { summaryText, type Tally, tallyAdd } from "../drill/tally";
import { FollowSequence } from "../drill/follow";
import type { GuitarDeps } from "./guitar-test";

const DOT_RIGHT = icon(`<path d="M3 8.5l3 3 7-7"/>`, 10);
const DOT_WRONG = icon(`<path d="M4 4l8 8M12 4l-8 8"/>`, 10);
const itemLabel = (it: DrillItem) => it.notes.map((n) => label(n.pc, n.pref)).join(" ");

export function createDrillPage(audio: () => AudioContext = () => new AudioContext(), deps: Partial<GuitarDeps> = {}): Page {
  const d: GuitarDeps = { openInput, listInputs, raf: (cb) => requestAnimationFrame(cb), caf: (id) => cancelAnimationFrame(id), ...deps };
  return (root, app) => {
    const tr = t();
    const td = tr.drill;
    const ds = app.state.settings.drill;
    const inst = INSTRUMENTS.find((i) => i.id === app.state.settings.instrumentId) ?? INSTRUMENTS[0];
    const n = inst.strings.length;
    const rng = Math.random;

    let ctx: AudioContext | undefined;
    let metronome: Metronome | undefined;
    let timeline: DrillTimeline | undefined;
    let resumeItem = 0; // the note to continue with after a stop
    let running = false;
    let posInCycle = 0;
    // step 1
    let items: DrillItem[] = [];
    let idx = 0;
    let seq: number[] = [];
    let autoTimer: ReturnType<typeof setInterval> | undefined;
    let remaining = 0;
    let labels = false;
    // guitar judging with the metronome
    const judge = new BeatJudge();
    let judging = false; // guitar is on and open, and this run is judged
    let lastFrameT = 0;
    let results = new Map<number, BeatResult>(); // judged beats, by beat index
    let passStart = 0; // beat index of the accent that opened the pass on screen
    let cycleFaulty = false;
    let streak = 0;
    let cleanOnNote = 0;
    let ignoreBefore = 0; // results of beats before the last note change belong to the old note
    let pendingStart = false; // Space while the microphone opens: start once it is ready // clean passes on the note now asked, in a row or not
    let tally: Tally = { cycles: 0, errors: [] };
    let follow: FollowSequence | null = null; // step 1 without metronome, with guitar
    const metroStep1 = () => ds.step === 1 && ds.step1Metronome;
    /** In step 1 passes decide (not seconds) with the metronome or when the guitar follows. */
    const step1Passes = () => ds.step1Metronome || guitar();
    const followMode = () => ds.step === 1 && !ds.step1Metronome && guitar() && gi.isOpen();

    root.innerHTML = `
      <a class="back" href="#/">${ICON.arrowLeft} ${tr.back.replace("← ", "")}</a>
      <h1>${td.title}</h1>
      <div class="bar">
        <span class="inseg" role="group" aria-label="${tr.session.input}" data-input-mode><span class="inseg-label">${tr.session.input}</span>
          <button type="button" data-mode="keyboard">${tr.session.keyboard}</button><button type="button" data-mode="guitar">${tr.session.guitar}</button></span>
        <label>${td.step} ${kbd(td.stepKeys[0])}${kbd(td.stepKeys[1])} <select data-step>${[1, 2, 3, 4, 5, 6].map((s) => `<option value="${s}">${s}</option>`).join("")}</select></label>
        <label>${td.tempo} <input type="range" min="30" max="200" step="1" data-bpm> <span data-bpmv></span> BPM</label>
        <label><input type="checkbox" data-random> ${td.random} ${kbd("R")}</label>
        <label data-step1-metro-wrap><input type="checkbox" data-step1-metro> ${td.step1Metronome}</label>
        <label><input type="checkbox" data-auto> ${tr.autoNext}</label>
        <label data-autowrap><input type="number" data-autoval> <span class="unit" data-autounit></span></label>
        <span class="unit" data-autoinfo></span>
      </div>
      <p class="status guitar-msg" data-guitar-msg></p>
      <div data-body></div>`;
    const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
    const body = $<HTMLElement>("[data-body]");
    // shortcuts (Space, arrows) must not go to a focused control
    root.addEventListener("change", (e) => (e.target as HTMLElement).blur?.());
    const save = () => app.save();

    // ---------- guitar: the same input switch, meter row and microphone as in Karten ----------
    const guitar = () => app.state.settings.answerInput === "guitar";
    const gi = createGuitarInput({
      app,
      deps: d,
      isWanted: guitar,
      onAnswer: (a) => onGuitarAnswer(a),
      onFrame: (tMs) => onGuitarFrame(tMs),
      onState: (kind) => {
        if (!gi.isOpen()) stopJudging(); // disconnected or failed: the metronome goes on, nothing is judged
        renderGuitarMsg();
        if (kind === "error" && pendingStart) {
          pendingStart = false;
          start(); // waited for the microphone, it failed: play anyway, unjudged (start says so)
        }
        if (ds.step === 1 && !ds.step1Metronome && items.length) {
          step1Show(); // follow mode starts or ends with the input
          step1Status();
        }
      },
    });
    $(".bar").after(gi.row);
    const modeBtns = [...root.querySelectorAll<HTMLButtonElement>("[data-input-mode] button")];
    function renderInput() {
      for (const b of modeBtns) b.setAttribute("aria-pressed", String(b.dataset.mode === app.state.settings.answerInput));
      gi.setShown(guitar());
      renderGuitarMsg();
    }
    /** An open error or "device disconnected", with the way to the guitar settings; the drill stays usable. */
    function renderGuitarMsg() {
      const msg = guitar() ? gi.error() : null;
      $("[data-guitar-msg]").innerHTML = msg ? `${msg} · <a href="#/fortschritt/gitarre">${tr.session.guitarSetup}</a>` : "";
    }
    function setInput(m: "keyboard" | "guitar") {
      if (app.state.settings.answerInput === m) return;
      app.state.settings.answerInput = m;
      save();
      if (pendingStart) stop(); // the wait was for the old input: Space starts fresh, nothing starts by itself
      gi.clearError();
      if (m === "guitar") void gi.open();
      else {
        gi.close();
        stopJudging();
      }
      renderInput();
      renderBar();
    }
    for (const b of modeBtns) b.addEventListener("click", () => setInput(b.dataset.mode as "keyboard" | "guitar"));
    function onGuitarAnswer(a: GuitarAnswer) {
      if (judging && running) judge.answer(a.midi, a.tMs);
      else if (followMode() && follow) followPlayed(a.midi);
    }
    function onGuitarFrame(tMs: number) {
      lastFrameT = tMs;
      if (judging && running) applyResults(judge.poll(tMs));
    }
    function stopJudging() {
      judging = false;
      judge.clear();
      results.clear();
      timeline?.setAuto(ds.auto); // no judging: the drill moves on after N passes again, it never gets stuck
      renderCount(0); // shown only while judged: clears it
      if (running) renderDots();
    }

    const cycleLen = () => (ds.step === 4 ? 2 * n : ds.step === 5 ? n : 2 * n - 2);

    function renderBar() {
      $<HTMLSelectElement>("[data-step]").value = String(ds.step);
      $<HTMLInputElement>("[data-bpm]").value = String(ds.bpm);
      $("[data-bpmv]").textContent = String(ds.bpm);
      $<HTMLInputElement>("[data-random]").checked = ds.stringOrder === "random";
      $<HTMLElement>("[data-step1-metro-wrap]").hidden = ds.step !== 1;
      $<HTMLInputElement>("[data-step1-metro]").checked = ds.step1Metronome;
      const auto = $<HTMLInputElement>("[data-auto]");
      auto.checked = ds.step === 5 || ds.auto;
      auto.disabled = ds.step === 5 || ds.step === 6;
      const val = $<HTMLInputElement>("[data-autoval]");
      const step1 = ds.step === 1 && !step1Passes();
      val.min = step1 ? "5" : "1";
      val.max = step1 ? "120" : "10";
      val.value = String(step1 ? ds.autoSeconds : ds.autoCycles);
      $<HTMLElement>("[data-autowrap]").hidden = ds.step >= 5;
      $("[data-autounit]").textContent = step1 ? "s" : td.cycles;
      $("[data-autoinfo]").textContent =
        ds.step >= 2 && ds.step <= 4
          ? td.perNote(Math.round((ds.autoCycles * cycleLen() * 60) / ds.bpm))
          : ds.step === 5
            ? td.step5Auto
            : "";
    }

    function board(highlight?: number, marks: Mark[] = []) {
      $("[data-board]").replaceChildren(renderFretboard(inst, { marks, highlightString: highlight, labels }));
    }

    // ---------- step 1: own pace ----------
    /** All places of the step-1 note: the help this step gives. */
    function step1Marks(pc: number): Mark[] {
      const marks: Mark[] = [];
      inst.strings.forEach((_, s) => {
        for (let f = 0; f <= inst.frets; f++) if (pitchClass(inst, s, f) === pc) marks.push({ string: s, fret: f, kind: "same" });
      });
      return marks;
    }
    function renderSeq() {
      const cur = follow ? follow.index() : -1;
      $("[data-seq]").innerHTML = seq.map((s, i) => `<span class="${i === cur ? "cur" : ""}">${stringNumber(inst, s)}</span>`).join(" ");
    }
    /** Follow mode: arm the input for the string the player is on now. */
    function followArm() {
      if (!follow) return;
      gi.arm(lastFrameT, accepts(items[idx].notes[0].pc, follow.current()));
    }
    function followPlayed(midi: number) {
      if (!follow) return;
      const pc = items[idx].notes[0].pc;
      const at = follow.current();
      const ok = accepts(pc, at)(midi);
      const res = follow.play(ok);
      if (!ok) {
        renderCount(res.streak);
        tally = tallyAdd(tally, pc, stringNumber(inst, at));
        $("[data-played]").textContent = td.played(noteText(midi));
        const fret = midi - inst.strings[at];
        board(at, [...step1Marks(pc), ...(fret >= 0 && fret <= inst.frets ? [{ string: at, fret, kind: "wrong" as const }] : [])]);
        followArm();
        return;
      }
      $("[data-played]").textContent = "";
      if (res.cycleDone) {
        tally = { ...tally, cycles: tally.cycles + 1 };
        if (res.clean) cleanOnNote++;
        seq = cycleStrings(1, n, ds.stringOrder, idx, rng, seq.at(-1));
        follow.restart(seq);
      }
      if (res.reached && ds.auto) {
        const summary = takeSummary();
        renderCount(res.streak); // the reached streak, shown until the new note is played
        step1Move(1, true);
        if (summary) $("[data-status]").textContent = summary;
        return;
      }
      renderCount(res.streak);
      board(follow.current(), step1Marks(pc));
      renderSeq();
      followArm();
    }
    function step1Show(keepCount = false) {
      const item = items[idx];
      const pc = item.notes[0].pc;
      seq = cycleStrings(1, n, ds.stringOrder, idx, rng, seq.at(-1));
      follow = followMode() ? new FollowSequence(seq, ds.autoCycles) : null;
      cleanOnNote = 0;
      if (!keepCount) renderCount(0);
      if (follow && autoTimer) {
        clearInterval(autoTimer); // the guitar follows now: clean passes move on, not seconds
        autoTimer = undefined;
      }
      $("[data-note]").textContent = label(item.notes[0].pc, item.notes[0].pref);
      $("[data-played]").textContent = "";
      renderSeq();
      if (follow) {
        board(follow.current(), step1Marks(pc));
        followArm();
      } else gi.disarm();
      $("[data-queue]").innerHTML = queueHtml(items, idx);
      if (!follow) board(undefined, step1Marks(pc));
    }
    /** The notes of the round as buttons; data-item is the index the click jumps to. */
    function queueHtml(list: DrillItem[], cur: number, start = 0): string {
      return list
        .map((it, i) => {
          const at = start + i === cur;
          return `<button type="button" data-item="${start + i}"${at ? ' class="cur" aria-current="true"' : ""}>${itemLabel(it)}</button>`;
        })
        .join("");
    }
    function showQueue(i: number) {
      if (!timeline) return;
      const r = timeline.round(i);
      $("[data-queue]").innerHTML = queueHtml(r.items, i, r.start);
    }
    /** Stopped: the note the next start begins with. */
    function showIdle(i: number) {
      if (!timeline) return;
      resumeItem = Math.max(0, i);
      const it = timeline.item(resumeItem);
      $("[data-note]").textContent = itemLabel(it);
      showQueue(resumeItem);
      board(undefined, metroStep1() ? step1Marks(it.notes[0].pc) : []);
    }
    /** A note picked by click (absolute item index) or by ← → (delta). */
    function pickItem(to: { item: number } | { delta: 1 | -1 }) {
      if (ds.step === 1 && !ds.step1Metronome) {
        const d = "delta" in to ? to.delta : to.item - idx;
        if (d) step1Move(d);
      } else if (running) jump("delta" in to ? to.delta : 0, 0, "item" in to ? to.item : undefined);
      else if (ds.step <= 5) showIdle("delta" in to ? resumeItem + to.delta : to.item);
    }
    /** keepCount: the streak that moved on stays visible until the new note is played. */
    function step1Move(delta: number, keepCount = false) {
      const summary = follow ? takeSummary() : "";
      idx += delta;
      if (idx >= items.length) {
        items = stepItems(1, rng, items.at(-1));
        idx = 0;
      }
      idx = Math.max(0, idx);
      remaining = ds.autoSeconds;
      app.ping?.();
      step1Show(keepCount);
      if (follow) $("[data-status]").innerHTML = `${summary ? `${summary} · ` : ""}${kbd("←")} ${kbd("→")} ${td.switchNote}`;
    }
    function step1Status() {
      $("[data-status]").innerHTML = !ds.auto || followMode() // followed by the guitar: Space does nothing there
        ? `${kbd("←")} ${kbd("→")} ${td.switchNote}`
        : autoTimer
          ? `${td.nextIn(remaining)} · ${kbd("Space")} ${td.stops}`
          : `${kbd("Space")} ${td.startsAuto}`;
    }
    function step1Toggle() {
      if (followMode()) {
        clearInterval(autoTimer); // followed by the guitar: clean passes move on, not seconds
        autoTimer = undefined;
        return;
      }
      if (!ds.auto) return;
      if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = undefined;
        app.pauseTracking?.();
      } else {
        remaining = ds.autoSeconds;
        autoTimer = setInterval(() => {
          app.ping?.();
          if (--remaining <= 0) step1Move(1);
          step1Status();
        }, 1000);
      }
      step1Status();
    }

    // ---------- steps 2–5: metronome ----------
    function showBeat(b: Beat, beat: number) {
      if (!timeline) return;
      if (b.kind === "countin") {
        $("[data-note]").textContent = "…";
        $("[data-string]").textContent = td.countIn(beat + 1, COUNT_IN);
        // step 1 keeps its help while counting in: the places of the note about to come
        board(undefined, metroStep1() ? step1Marks(timeline.item(resumeItem).notes[0].pc) : []);
        return;
      }
      if (metroStep1()) {
        board(b.string, step1Marks(b.note.pc)); // step 1 keeps its help on the neck
      }
      posInCycle = b.accent ? 0 : posInCycle + 1;
      if (b.accent) {
        passStart = beat;
        if (judging) renderCount(streak); // after a note change the old streak stays visible until here
      }
      for (const k of results.keys()) if (k < passStart - cycleLen()) results.delete(k);
      resumeItem = b.itemIndex;
      $("[data-note]").textContent = label(b.note.pc, b.note.pref);
      $("[data-string]").textContent = tr.string(stringNumber(inst, b.string));
      $("[data-played]").textContent = "";
      renderDots();
      const tl = timeline;
      showQueue(b.itemIndex);
      if (!metroStep1()) board(b.string);
      const early = results.get(beat); // a pluck judged before its beat sounded keeps its feedback
      if (early?.result === "wrong") showWrong(b, early);
    }
    /** "gespielt: C₃" and the red spot on the asked string (with the step-1 help kept). */
    function showWrong(b: Extract<Beat, { kind: "note" }>, r: BeatResult) {
      if (r.midi === null) return;
      $("[data-played]").textContent = td.played(noteText(r.midi));
      const fret = r.midi - inst.strings[b.string];
      const help = metroStep1() ? step1Marks(b.note.pc) : [];
      board(b.string, [...help, ...(fret >= 0 && fret <= inst.frets ? [{ string: b.string, fret, kind: "wrong" as const }] : [])]);
    }
    /** Beat dots of the running pass: the current one, the judged ones coloured, with the offset as a small mark. */
    function renderDots() {
      const spb = 60000 / ds.bpm;
      $("[data-beats]").innerHTML = Array.from({ length: cycleLen() }, (_, i) => {
        const r = results.get(passStart + i);
        const off = r?.offsetMs != null ? `<span class="beat-off" style="left:${50 + Math.max(-50, Math.min(50, (r.offsetMs / spb) * 100))}%"></span>` : "";
        const mark = r?.result === "right" ? DOT_RIGHT : r?.result === "wrong" ? DOT_WRONG : ""; // shape, not only colour
        return `<span class="${i === posInCycle ? "on" : ""}"${r ? ` data-result="${r.result}"` : ""}>${mark}${off}</span>`;
      }).join("");
    }
    /** Index of a note beat within its pass: beats since the accent that opened it. */
    function posOf(tl: DrillTimeline, beat: number) {
      let k = beat;
      while (k > COUNT_IN) {
        const b = tl.beat(k);
        if (b.kind === "note" && b.accent) break;
        k--;
      }
      return beat - k;
    }
    const accepts = (pc: number, s: number) => (m: number) => {
      const f = m - inst.strings[s];
      return f >= 0 && f <= inst.frets && m % 12 === pc;
    };
    function applyResults(rs: BeatResult[]) {
      const tl = timeline;
      if (!tl) return;
      for (const r of rs) {
        const b = tl.beat(r.beat);
        if (b.kind !== "note" || r.beat < ignoreBefore) continue;
        const pos = posOf(tl, r.beat);
        results.set(r.beat, r);
        if (r.result !== "right") {
          cycleFaulty = true;
          tally = tallyAdd(tally, b.note.pc, stringNumber(inst, b.string));
        }
        if (r.result === "wrong") showWrong(b, r);
        if (pos === cycleLen() - 1) passDone(r.beat);
      }
      if (rs.length) renderDots();
    }
    /** A pass ended: count it, and after enough clean passes in a row move on to the next note. */
    function passDone(lastBeat: number) {
      tally = { ...tally, cycles: tally.cycles + 1 };
      streak = cycleFaulty ? 0 : streak + 1;
      if (!cycleFaulty) cleanOnNote++;
      cycleFaulty = false;
      runStatus();
      if (ds.auto && ds.step !== 5 && streak >= ds.autoCycles) jump(1, lastBeat + 1); // never rewrite the pass's own last beat
    }
    function runStatus(count = true) {
      const keys = `${kbd("Space")} ${td.stops} · ${kbd("←")} ${kbd("→")} ${td.switchNote}`;
      $("[data-status]").innerHTML = keys;
      if (count) renderCount(streak);
    }
    /** "✓ 2 / 3" (clean passes in a row toward auto-advance) and the clean passes on this note; only when judged. */
    function renderCount(inRow: number) {
      const el = body.querySelector("[data-count]");
      if (!el) return;
      const shown = (judging && running && ds.step !== 5) || !!follow;
      el.innerHTML = shown
        ? `<span class="count-row" title="${td.inRowTitle}">${ICON.check}${inRow}${ds.auto ? ` / ${ds.autoCycles}` : ""}</span><span class="count-note">${td.cleanOnNote(cleanOnNote)}</span>`
        : "";
    }
    /** The round so far as text; the round starts again afterwards. */
    function takeSummary(): string {
      if (!tally.cycles && !tally.errors.length) return "";
      const text = summaryText(tally, (pc, k) => td.noteOnString(label(pc, "sharp"), k));
      tally = { cycles: 0, errors: [] };
      return text;
    }
    function newTimeline(items?: DrillItem[], startItem = 0) {
      return new DrillTimeline({
        step: (ds.step === 1 ? 2 : ds.step) as 2 | 3 | 4 | 5, n, order: ds.stringOrder, // step 1 with metronome runs like step 2
        auto: judging && ds.step !== 5 ? false : ds.auto, // judged runs move on after clean passes in the drill itself
        autoCycles: ds.autoCycles, rng, items, startItem,
      });
    }
    function start() {
      try {
        ctx ??= audio();
        void ctx.resume?.();
        metronome ??= new Metronome(ctx);
      } catch {
        $("[data-status]").textContent = td.noAudio; // no sound: say so instead of silently doing nothing
        return;
      }
      // keep the order shown in the preview and continue where the last run stopped
      judging = guitar() && gi.isOpen();
      const tl = newTimeline(timeline?.itemList(), resumeItem);
      timeline = tl;
      const mctx = ctx;
      judge.clear();
      results.clear();
      cycleFaulty = false;
      streak = 0;
      cleanOnNote = 0;
      ignoreBefore = 0;
      tally = { cycles: 0, errors: [] };
      if (judging) gi.arm(ctxToPerfMs(mctx, mctx.currentTime), (m) => judge.acceptsAt(lastFrameT)(m));
      metronome.start(ds.bpm, (beat, when) => {
        const b = tl.beat(beat);
        if (judging && b.kind === "note") judge.add(beat, ctxToPerfMs(mctx, when), 60000 / ds.bpm, accepts(b.note.pc, b.string));
        return { accent: b.accent };
      }, (beat) => {
        app.ping?.();
        showBeat(tl.beat(beat), beat);
      });
      running = true;
      runStatus();
      if (guitar() && !judging) $("[data-status]").innerHTML = `${td.micUnjudged} · ${$("[data-status]").innerHTML}`;
    }
    /** Space: with the guitar chosen and its microphone still opening, wait for it so the round is judged. */
    function startOrWait() {
      if (pendingStart) return;
      if (!guitar() || gi.isOpen() || gi.error()) return start();
      pendingStart = true;
      $("[data-status]").textContent = td.waitingForMic;
      void gi.open(() => {
        if (!pendingStart) return;
        pendingStart = false;
        start();
      });
    }
    function stop(): string {
      pendingStart = false;
      if (running) app.pauseTracking?.();
      metronome?.stop();
      const summary = judging ? takeSummary() : "";
      running = false;
      judging = false;
      gi.disarm();
      judge.clear();
      if ($("[data-status]")) $("[data-status]").innerHTML = `${summary ? `${summary} · ` : ""}${kbd("Space")} ${td.toStart}`;
      return summary;
    }
    function jump(delta: 1 | -1 | 0, atLeast = 0, item?: number) {
      if (!running || !metronome || !timeline) return;
      const from = Math.max(metronome.nextUnplayedBeat(), COUNT_IN, atLeast);
      if (item !== undefined) timeline.jumpTo(item, from);
      else if (delta) timeline.jump(delta, from);
      else return;
      ignoreBefore = from;
      if (judging) {
        judge.dropFrom(from); // beats planned for the old note
        const summary = takeSummary();
        streak = 0;
        cleanOnNote = 0;
        cycleFaulty = false;
        runStatus(false);
        if (summary) $("[data-status]").innerHTML = `${summary} · ${$("[data-status]").innerHTML}`;
      }
      metronome.resync(from);
    }

    // ---------- render per step ----------
    function renderStep() {
      const summary = stop(); // the round so far, shown again in the new step
      clearInterval(autoTimer);
      autoTimer = undefined;
      renderBar();
      if (ds.step === 6) {
        body.innerHTML = `
          <div class="stage"><div class="big">${ds.bpm}</div><div class="sub">BPM</div></div>
          <p class="instr">${td.step6}</p>
          <p class="actions"><button type="button" class="primary" data-goto2>${td.toStep2}</button></p>`;
        $("[data-goto2]").addEventListener("click", () => setStep(2));
        return;
      }
      body.innerHTML = `
        <div class="queue" data-queue></div>
        <div class="stage"><div class="big" data-note></div><div class="sub" data-string></div><div class="played" data-played></div></div>
        <div class="beats-row"><div class="beats" data-beats aria-hidden="true"></div><div class="pass-count" data-count aria-live="polite"></div></div>
        <div data-board></div>
        ${ds.step === 1 ? `<p class="seq" data-seq></p>
          <p class="labels-toggle"><label><input type="checkbox" data-labels ${labels ? "checked" : ""}> ${td.noteNames}</label></p>` : ""}
        <p class="instr">${td.instructions[ds.step]}</p>
        <p class="hint">${td.hints[ds.step]}</p>
        <p class="status" data-status></p>`;
      if (metroStep1()) {
        $<HTMLInputElement>("[data-labels]").addEventListener("change", (e) => {
          labels = (e.target as HTMLInputElement).checked;
          if (!running) showIdle(resumeItem); // running: the next beat draws it
        });
        $<HTMLElement>("[data-seq]").hidden = true;
        timeline = newTimeline();
        showIdle(0);
        stop();
      } else if (ds.step === 1) {
        $<HTMLInputElement>("[data-labels]").addEventListener("change", (e) => {
          labels = (e.target as HTMLInputElement).checked;
          const pc = items[idx].notes[0].pc; // redraw only: the pass and its position stay
          board(follow ? follow.current() : undefined, step1Marks(pc));
        });
        $("[data-string]").textContent = td.ownPace;
        items = stepItems(1, rng);
        idx = 0;
        seq = [];
        step1Show();
        step1Status();
      } else {
        timeline = newTimeline();
        showIdle(0);
        stop();
      }
      if (summary) $("[data-status]").innerHTML = `${summary} · ${$("[data-status]").innerHTML}`;
    }
    function setStep(step: DrillSettings["step"]) {
      ds.step = step;
      save();
      renderStep();
    }

    // ---------- controls ----------
    $<HTMLSelectElement>("[data-step]").addEventListener("change", (e) =>
      setStep(Number((e.target as HTMLSelectElement).value) as DrillSettings["step"]),
    );
    $<HTMLInputElement>("[data-bpm]").addEventListener("input", (e) => {
      ds.bpm = Number((e.target as HTMLInputElement).value);
      save();
      renderBar();
      if (ds.step === 6) $(".big").textContent = String(ds.bpm);
      if (running && metronome) {
        if (judging) {
          judge.dropFrom(metronome.nextUnplayedBeat()); // those beats are planned again with the new tempo
          cycleFaulty = true; // a pass across a tempo change is not clean
        }
        metronome.setBpm(ds.bpm);
      }
    });
    const toggleRandom = () => {
      ds.stringOrder = ds.stringOrder === "random" ? "original" : "random";
      save();
      if (ds.step === 1) {
        renderBar();
        seq = [];
        step1Show();
      } else renderStep();
    };
    $<HTMLInputElement>("[data-random]").addEventListener("change", toggleRandom);
    $<HTMLInputElement>("[data-step1-metro]").addEventListener("change", (e) => {
      ds.step1Metronome = (e.target as HTMLInputElement).checked;
      save();
      renderStep();
    });
    $<HTMLInputElement>("[data-auto]").addEventListener("change", (e) => {
      ds.auto = (e.target as HTMLInputElement).checked;
      save();
      renderStep();
    });
    $<HTMLInputElement>("[data-autoval]").addEventListener("change", (e) => {
      const v = Math.round(Number((e.target as HTMLInputElement).value));
      if (ds.step === 1 && !step1Passes()) ds.autoSeconds = Math.min(120, Math.max(5, v || 30));
      else ds.autoCycles = Math.min(10, Math.max(1, v || 3));
      save();
      renderStep();
    });

    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement)?.closest?.("input[type=number], select") || e.repeat) return;
      if (e.key === " ") {
        e.preventDefault();
        if (ds.step === 1 && !ds.step1Metronome) step1Toggle();
        else if (ds.step <= 5) running ? stop() : startOrWait();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const d = e.key === "ArrowRight" ? 1 : -1;
        pickItem({ delta: d });
      } else if (e.key === "PageDown" || e.key === "PageUp") {
        e.preventDefault();
        const next = Math.min(6, Math.max(1, ds.step + (e.key === "PageDown" ? 1 : -1)));
        if (next !== ds.step) setStep(next as DrillSettings["step"]);
      } else if (e.key === "Escape" && running) {
        stop();
      } else if (e.key === "r" || e.key === "R") {
        toggleRandom();
      }
    }
    window.addEventListener("keydown", onKey);
    body.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-queue] button");
      if (b) pickItem({ item: Number(b.dataset.item) });
    });
    renderInput();
    if (guitar()) void gi.open(); // tune and check the input before starting
    renderStep();

    return () => {
      window.removeEventListener("keydown", onKey);
      gi.dispose();
      metronome?.stop();
      clearInterval(autoTimer);
      void ctx?.close();
    };
  };
}

export const drillPage: Page = createDrillPage();
