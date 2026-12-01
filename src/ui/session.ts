import { buildCards, type Card, CARD_KINDS, isArea, KEYBOARD_ONLY, type CardKind, type Direction, type Position, targetFor, unlockOrder, type ZoneCard } from "../core/cards";
import { textPrompt } from "./text-prompt";
import { createVoice, type Voice } from "./voice";
import { type InputState, parseKey } from "../core/input";
import { INSTRUMENTS, isNatural, pitchClass, stringNumber } from "../core/instrument";
import { cardWeight, gapFor, Selector, weakPool } from "../core/select";
import { confidence, isSeated, MAX_MS, MAX_MS_PER_PLACE, recordAttempt, setGuitarScale } from "../core/stats";
import type { GuitarAnswer } from "../audio/guitar-answers";
import { listInputs, openInput } from "../audio/input";
import { positionsFor } from "../audio/pitch";
import type { GuitarDeps } from "./guitar-test";
import { getUnlocked } from "../core/store";
import { applyTargetChange, tryUnlock, unlockedIdsFor } from "../core/unlock";
import { outlook } from "../core/outlook";
import type { Page } from "../main";
import { kbd, num, secs } from "./fmt";
import { ICON } from "./icons";
import { currentNaming, label, t } from "./i18n";
import { type Mark, renderFretboard } from "./fretboard";
import { attachPopup, cardPopupHtml, type HeatKind, heatMarks } from "./heat";
import { createGuitarInput, noteText } from "./guitar-input";

const SPACE_BOUNCE_MS = 400;
const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph"]);
const ALL_NAMES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

type Phase = "idle" | "asking" | "feedback" | "paused";

/** A wrong click is heard first, the asked place right after it. */
const RIGHT_TONE_DELAY_MS = 400;

/** Pointer movement on the board (px since the answer) that counts as "I want to look": holds auto-next. */
const HOLD_MOVE_PX = 15;

export function sessionPage(mode: "learn" | "weak", deps: Partial<GuitarDeps> & { voice?: Voice } = {}): Page {
  const d: GuitarDeps = { openInput, listInputs, raf: (cb) => requestAnimationFrame(cb), caf: (id) => cancelAnimationFrame(id), ...deps };
  return (root, app) => {
    const voice = deps.voice ?? createVoice();
    let rightToneTimer: ReturnType<typeof setTimeout> | undefined;
    const tr = t();
    const DIR_LABEL = tr.dir;
    const settings = app.state.settings;
    const inst = INSTRUMENTS.find((i) => i.id === settings.instrumentId) ?? INSTRUMENTS[0];
    const allCards = buildCards(inst);
    const byId = new Map(allCards.map((c) => [c.id, c]));
    const totals: Record<CardKind, number> = { pos2name: 0, text2name: 0, name2pos: 0, zone: 0, allnote: 0 };
    for (const c of allCards) totals[c.dir]++;
    const selector = new Selector();

    let phase: Phase = "idle";
    let card: Card | undefined;
    let spelling = "";
    let prompt = ""; // text → name: the question in words, fixed for the question
    let shownAt = 0;
    let input: InputState = { pending: 0 };
    let marks: Mark[] = [];
    let feedbackTimer: number | undefined;
    let timerLeft = 0; // ms still to wait before auto-advance
    let timerFrom = 0; // when the current wait started
    let hovering = false; // the pointer was moved on purpose on the board: hold the timer
    let pointer: { x: number; y: number } | null = null; // last pointer position on the board
    let holdFrom: { x: number; y: number } | null = null; // where the pointer was when the evaluation began
    let evaluated = false; // an evaluation exists in this session: a pause shows it
    let lastLine = "";
    let lastCorrect = true;
    // zone question in progress: spots found so far and wrong clicks
    let found = new Set<string>();
    let zoneMisses: Position[] = [];
    let extraMisses = 0; // guitar: wrong notes in a zone question that lie nowhere in the zone
    // guitar input: open only while Karten runs with guitar
    let disposed = false;
    let heardNotes: number[] = []; // what the microphone heard for the current question
    let lastViaGuitar = false; // the answer on screen was played: a click on the board corrects it
    let lastClicked: { string: number; fret: number } | undefined;
    let heardAt: { string: number; fret: number } | undefined; // where the played note lies on the asked string
    let lastCorrected = false;

    const stats = (id: string) => app.state.cards[id];
    const target = (dir: Direction) => settings.targetMs[dir];
    const targetOf = (c: Card) => targetFor(c, settings.targetMs);
    const guitar = () => settings.answerInput === "guitar";
    /** The types asked now: with guitar, position → name cannot be played; the keyboard choice stays saved. */
    const kinds = (): CardKind[] => {
      if (!guitar()) return settings.cardTypes;
      const playable = settings.cardTypes.filter((k) => !KEYBOARD_ONLY.includes(k));
      return playable.length ? playable : ["name2pos"];
    };
    /** The note of a place, keyboard input only (a guitar's microphone would hear it) and when switched on. */
    const tone = (s: number, f: number) => {
      if (settings.sound && !guitar()) voice.play(s, f);
    };
    /** Nothing rings into the next question: fade out and drop a pending "right note". */
    const silence = () => {
      clearTimeout(rightToneTimer);
      rightToneTimer = undefined;
      voice.stop();
    };
    /** Position → name and text → name: the answer is a name (keyboard or name buttons). */
    const byName = (c?: Card): c is Extract<Card, { dir: "pos2name" | "text2name" }> => c?.dir === "pos2name" || c?.dir === "text2name";
    /** A₂: the octave as subscript digits, so the result line in mono type stays one tidy run of text. */
    const noteHtml = noteText;
    const dirs = (): Direction[] => kinds().filter((k): k is Direction => k === "pos2name" || k === "name2pos");
    const kindLabel = (k: CardKind) => (k === "zone" || k === "text2name" || k === "allnote" ? tr.session.kinds[k] : DIR_LABEL[k]);
    const unlockedIds = (k: CardKind) => unlockedIdsFor(inst, k, getUnlocked(app.state, inst));
    const conf = (c: Card) => confidence(stats(c.id), targetOf(c));
    /** A card never answered has no confidence yet: show "–", not 0,00. */
    const confText = (c: Card) => (stats(c.id)?.attempts.length ? num(conf(c), 2) : "–");

    function pool(): Card[] {
      const ids = new Set(kinds().flatMap((k) => [...unlockedIds(k)]));
      const unlocked = allCards.filter((c) => ids.has(c.id));
      return mode === "weak" ? weakPool(unlocked, settings.weakN, conf) : unlocked;
    }

    root.innerHTML = `
      <a class="back" href="#/">${ICON.arrowLeft} ${tr.back.replace("← ", "")}</a>
      <h1>${mode === "learn" ? tr.session.titleLearn : tr.session.titleWeak}</h1>
      <div class="head" data-head>
        <div class="head-row">
          <span class="multi" data-types>
            <button type="button" class="multi-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="session-types" title="${tr.session.types}"></button>
            <span class="multi-pop" id="session-types" role="group" aria-label="${tr.session.types}" hidden>
              ${CARD_KINDS.map((k) => `<label><input type="checkbox" value="${k}"> ${kindLabel(k)}<span class="kind-count" data-kind-count="${k}"></span>${KEYBOARD_ONLY.includes(k) ? ` <span class="only-kb" data-only-kb>${tr.session.onlyKeyboard}</span>` : ""}</label>`).join("")}
            </span></span>
          <span class="inseg" role="group" aria-label="${tr.session.input}" data-input-mode><span class="inseg-label">${tr.session.input}</span>
            <button type="button" data-mode="keyboard">${tr.session.keyboard}</button><button type="button" data-mode="guitar">${tr.session.guitar}</button></span>
          <button type="button" class="chip" data-chip-target aria-haspopup="dialog" aria-expanded="false" aria-controls="session-settings"></button>
          <button type="button" class="chip" data-chip-auto aria-haspopup="dialog" aria-expanded="false" aria-controls="session-settings"></button>
          <span class="head-spacer"></span>
          <span class="settings-wrap" data-settings-wrap>
            <button type="button" class="icon-btn" data-settings-btn aria-label="${tr.session.settings}" title="${tr.session.settings}" aria-haspopup="dialog" aria-expanded="false" aria-controls="session-settings">${ICON.sliders}</button>
            <div class="settings-pop" id="session-settings" data-settings role="group" aria-label="${tr.session.settings}" hidden>
              <h2>${tr.session.targets}</h2>
              <label>${DIR_LABEL.pos2name}<span><input type="number" min="0.1" max="30" step="0.1" data-target="pos2name"> s</span></label>
              <label>${DIR_LABEL.name2pos}<span><input type="number" min="0.1" max="30" step="0.1" data-target="name2pos"> s</span></label>
              <label>${tr.session.guitar}<span><input type="number" min="0.1" max="30" step="0.1" data-target-guitar> s</span></label>
              <h2>${tr.autoNext} <span class="settings-for" data-auto-for></span></h2>
              <label class="settings-check"><input type="checkbox" data-autonext> ${tr.session.autoOn}</label>
              <label>${tr.session.autoOk}<span><input type="number" min="0.5" max="10" step="0.1" data-auto-ok> s</span></label>
              <label>${tr.session.autoBad}<span><input type="number" min="0.5" max="10" step="0.1" data-auto-bad> s</span></label>
              <label class="settings-check"><input type="checkbox" data-sound> ${tr.session.soundOn}</label>
              ${mode === "weak" ? `<h2>${tr.session.titleWeak}</h2><label>${tr.session.count}<span><input type="number" min="5" step="1" data-weakn></span></label>` : ""}
            </div>
          </span>
        </div>
      </div>
      <div class="stage" data-stage></div>
      <div data-board></div>
      <div class="names" data-names></div>
      ${tr.session.keysHint[currentNaming()] ? `<p class="status" data-keyshint>${tr.session.keysHint[currentNaming()]}</p>` : ""}
      <div class="stats" data-stats></div>
      <div class="autobar" data-autobar aria-hidden="true"></div>
      <p class="hint correct-hint" data-correct-hint hidden>${tr.session.correctHint}</p>
      <p class="actions"><button type="button" class="primary" data-next hidden>${tr.next} ${kbd("Space")}</button> <span class="pause-hint" data-pausehint hidden>${kbd("P")} ${tr.session.pause}</span></p>
      <section class="eval" data-eval hidden></section>
      <p class="hint" data-hint></p>`;
    const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
    // the guitar input (meter row, tuner, answers) shared with the drill
    const gi = createGuitarInput({
      app,
      deps: d,
      isWanted: guitar,
      onAnswer: (a) => phase === "asking" && onGuitarAnswer(a),
      onState: (kind) => {
        if (disposed) return;
        if (kind === "ended" && (phase === "asking" || phase === "feedback")) pause();
        else if (kind !== "opened") renderStage();
      },
    });
    $("[data-head]").append(gi.row);
    const withMic = (then: () => void) => (guitar() ? gi.open(then) : then());
    const stage = $<HTMLElement>("[data-stage]");
    const board = $<HTMLElement>("[data-board]");
    const names = $<HTMLElement>("[data-names]");
    const nextBtn = $<HTMLButtonElement>("[data-next]");
    const pauseHint = $<HTMLElement>("[data-pausehint]");
    const evalEl = $<HTMLElement>("[data-eval]");
    const popup = attachPopup(root);
    nextBtn.addEventListener("click", () => phase === "feedback" && nextQuestion());
    // auto-advance: own on/off and waits per input; the bar shows the wait, the pointer on the evaluation holds it
    const auto = () => settings.autoNextBy[settings.answerInput];
    const autoNext = $<HTMLInputElement>("[data-autonext]");
    const autoOk = $<HTMLInputElement>("[data-auto-ok]");
    const autoBad = $<HTMLInputElement>("[data-auto-bad]");
    const autobar = $<HTMLElement>("[data-autobar]");
    const renderAutoControls = () => {
      autoNext.checked = auto().on;
      autoOk.value = String(auto().okMs / 1000);
      autoBad.value = String(auto().badMs / 1000);
    };
    renderAutoControls();
    const soundBox = $<HTMLInputElement>("[data-sound]");
    soundBox.checked = settings.sound;
    soundBox.addEventListener("change", () => {
      settings.sound = soundBox.checked;
      app.save();
      if (!settings.sound) silence();
    });
    autoNext.addEventListener("change", () => {
      auto().on = autoNext.checked;
      app.save();
      renderChips();
      // applies to the answer on screen too, not only from the next one on; a running timer keeps its deadline
      if (phase === "feedback") {
        if (!auto().on) stopAutoNext();
        else if (!autobar.hasAttribute("data-running")) startAutoNext(lastCorrect);
      }
    });
    for (const [el, k] of [[autoOk, "okMs"], [autoBad, "badMs"]] as const)
      el.addEventListener("change", () => {
        const v = Number(el.value);
        if (Number.isFinite(v) && v > 0) auto()[k] = Math.round(Math.min(10, Math.max(0.5, v)) * 10) * 100;
        el.value = String(auto()[k] / 1000);
        app.save();
        renderChips();
      });
    function stopAutoNext() {
      clearTimeout(feedbackTimer);
      feedbackTimer = undefined;
      timerLeft = 0;
      autobar.removeAttribute("data-running");
      autobar.removeAttribute("data-paused");
    }
    function runTimer() {
      if (hovering) return void autobar.setAttribute("data-paused", "");
      autobar.removeAttribute("data-paused");
      timerFrom = Date.now();
      feedbackTimer = window.setTimeout(nextQuestion, timerLeft);
    }
    function holdTimer() {
      if (feedbackTimer === undefined) return;
      clearTimeout(feedbackTimer);
      feedbackTimer = undefined;
      timerLeft = Math.max(0, timerLeft - (Date.now() - timerFrom));
      autobar.setAttribute("data-paused", "");
    }
    function startAutoNext(correct: boolean) {
      stopAutoNext();
      hovering = false;
      holdFrom = pointer; // movement is measured from where the pointer was at the answer
      if (!auto().on) return;
      timerLeft = correct ? auto().okMs : auto().badMs;
      autobar.style.animationDuration = `${timerLeft}ms`;
      void autobar.offsetWidth; // restart the bar's animation
      autobar.setAttribute("data-running", "");
      runTimer();
    }
    // only a clear movement on the board holds (a twitch after a click does not); it resumes when the pointer leaves
    const boardEl = $<HTMLElement>("[data-board]");
    boardEl.addEventListener("mousemove", (e) => {
      const at = { x: e.clientX, y: e.clientY };
      if (phase !== "feedback") return void (pointer = at);
      holdFrom ??= pointer ?? at;
      pointer = at;
      if (hovering || Math.hypot(at.x - holdFrom.x, at.y - holdFrom.y) < HOLD_MOVE_PX) return;
      hovering = true;
      holdTimer();
    });
    boardEl.addEventListener("mouseleave", () => {
      pointer = null;
      if (!hovering) return;
      hovering = false;
      if (autobar.hasAttribute("data-running") && feedbackTimer === undefined && phase === "feedback") runTimer();
    });
    // positions locked by lowering a target on this page; raising it again gives back those that sit at the new value
    const lockedByDrop: Record<Direction, Set<number>> = { pos2name: new Set(), name2pos: new Set() };

    for (const dir of ["pos2name", "name2pos"] as Direction[]) {
      const el = $<HTMLInputElement>(`[data-target='${dir}']`);
      el.value = String(target(dir) / 1000);
      el.addEventListener("change", () => {
        const v = Number(el.value);
        if (!Number.isFinite(v) || v <= 0) return void (el.value = String(target(dir) / 1000));
        const next = Math.round(Math.min(30, Math.max(0.1, v)) * 1000);
        setGuitarScale({ ...settings.targetMs, [dir]: next }); // guitar times are read against name→position
        const u = getUnlocked(app.state, inst);
        if (next !== target(dir))
          u[dir] = applyTargetChange(inst, dir, u[dir], lockedByDrop[dir], next < target(dir) ? "lower" : "raise", (id) => isSeated(stats(id), next));
        settings.targetMs[dir] = next;
        setGuitarScale(settings.targetMs);
        app.save();
        renderStatus();
        if (phase === "feedback" && card) renderEval(card.dir);
      });
    }
    // card types: a combo box with checkboxes; the last remaining type cannot be unticked
    const picker = $<HTMLElement>("[data-types]");
    const pickBtn = picker.querySelector<HTMLButtonElement>(".multi-btn")!;
    const pickPop = picker.querySelector<HTMLElement>(".multi-pop")!;
    const boxes = [...pickPop.querySelectorAll<HTMLInputElement>("input")];
    const renderPicker = () => {
      for (const b of boxes) {
        const off = guitar() && KEYBOARD_ONLY.includes(b.value as CardKind);
        b.checked = kinds().includes(b.value as CardKind);
        b.disabled = off || (b.checked && kinds().length === 1);
        (b.parentElement as HTMLElement).title = off ? tr.session.onlyKeyboard : "";
      }
      for (const el of pickPop.querySelectorAll<HTMLElement>("[data-only-kb]")) el.hidden = !guitar();
      pickBtn.innerHTML = `${kinds().map(kindLabel).join(", ")} ${ICON.chevronDown}`;
    };
    const openPicker = (open: boolean) => {
      if (!open && pickPop.contains(document.activeElement)) pickBtn.focus(); // focus must not stay in a hidden box
      pickPop.hidden = !open;
      pickBtn.setAttribute("aria-expanded", String(open));
    };
    pickBtn.addEventListener("click", () => {
      openSettings(false); // one popover at a time
      openPicker(pickPop.hidden !== false); // hidden may also be "until-found"
    });
    const onDocClick = (e: MouseEvent) => {
      if (!picker.contains(e.target as Node)) openPicker(false);
    };
    document.addEventListener("click", onDocClick);
    for (const b of boxes)
      b.addEventListener("change", () => {
        // with guitar and only keyboard-only kinds chosen, name → position is ticked as a fallback, not as a choice
        const fallback = guitar() && settings.cardTypes.every((k) => KEYBOARD_ONLY.includes(k));
        const chosen = CARD_KINDS.filter((k) => boxes.find((x) => x.value === k)!.checked && !(fallback && k === "name2pos"));
        // with guitar the keyboard-only boxes are greyed: keep whether the keyboard asks them
        const kept = guitar() ? settings.cardTypes.filter((k) => KEYBOARD_ONLY.includes(k)) : [];
        settings.cardTypes = CARD_KINDS.filter((k) => kept.includes(k) || (chosen.includes(k) && !(guitar() && KEYBOARD_ONLY.includes(k))));
        renderPicker();
        renderStatus();
        app.save();
        if (phase === "asking" || phase === "feedback") nextQuestion();
      });
    renderPicker();
    if (mode === "weak") {
      const el = $<HTMLInputElement>("[data-weakn]");
      el.value = String(settings.weakN);
      el.addEventListener("change", () => {
        settings.weakN = Math.max(5, Math.round(Number(el.value) || 10));
        el.value = String(settings.weakN);
        app.save();
      });
    }

    const targetGuitar = $<HTMLInputElement>("[data-target-guitar]");
    targetGuitar.value = String(settings.targetMs.guitar / 1000);
    targetGuitar.addEventListener("change", () => {
      const v = Number(targetGuitar.value);
      const before = settings.targetMs.guitar;
      if (Number.isFinite(v) && v > 0) settings.targetMs.guitar = Math.round(Math.min(30, Math.max(0.1, v)) * 1000);
      targetGuitar.value = String(settings.targetMs.guitar / 1000);
      setGuitarScale(settings.targetMs);
      // guitar answers count for name → position: lock and give back there, like the keyboard target does
      if (settings.targetMs.guitar !== before) {
        const u = getUnlocked(app.state, inst);
        const change = settings.targetMs.guitar < before ? "lower" : "raise";
        u.name2pos = applyTargetChange(inst, "name2pos", u.name2pos, lockedByDrop.name2pos, change, (id) => isSeated(stats(id), target("name2pos")));
      }
      app.save();
      renderStatus();
      if (phase === "feedback" && card) renderEval(card.dir);
    });
    const modeBtns = [...root.querySelectorAll<HTMLButtonElement>("[data-input-mode] button")];
    function renderInputControls() {
      for (const b of modeBtns) b.setAttribute("aria-pressed", String(b.dataset.mode === settings.answerInput));
      gi.setShown(guitar());
      $("[data-auto-for]").textContent = `(${guitar() ? tr.session.guitar : tr.session.keyboard})`;
      renderChips();
    }

    /** "Ziel 5 s" / "Ziel 3 / 3 s" and "Auto 1,5 / 4 s" / "Auto aus": the values of the active input at a glance. */
    const sec = (ms: number) => num(ms / 1000, ms % 1000 ? 1 : 0);
    function renderChips() {
      const targets = guitar()
        ? [settings.targetMs.guitar]
        : [...new Set(kinds().map((k) => (KEYBOARD_ONLY.includes(k) ? "pos2name" : "name2pos")))].sort().reverse().map((d) => settings.targetMs[d]);
      $("[data-chip-target]").textContent = tr.session.chipTarget(targets.map(sec).join(" / "));
      const a = auto();
      $("[data-chip-auto]").textContent = a.on ? tr.session.chipAuto(sec(a.okMs), sec(a.badMs)) : tr.session.chipAutoOff;
    }

    // settings popover: the values changed now and then, out of the way; Esc and an outside click close it
    const settingsWrap = $<HTMLElement>("[data-settings-wrap]");
    const settingsPop = $<HTMLElement>("[data-settings]");
    const settingsBtn = $<HTMLButtonElement>("[data-settings-btn]");
    const openSettings = (open: boolean) => {
      settingsPop.hidden = !open;
      for (const b of [settingsBtn, $("[data-chip-target]"), $("[data-chip-auto]")]) b.setAttribute("aria-expanded", String(open));
    };
    settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openPicker(false);
      openSettings(settingsPop.hidden !== false); // hidden may also be "until-found"
    });
    for (const chip of ["[data-chip-target]", "[data-chip-auto]"])
      $(chip).addEventListener("click", (e) => {
        e.stopPropagation();
        openPicker(false);
        openSettings(true);
      });
    const onSettingsOutside = (e: MouseEvent) => {
      if (!settingsWrap.contains(e.target as Node)) openSettings(false);
    };
    document.addEventListener("click", onSettingsOutside);

    for (const b of modeBtns) b.addEventListener("click", () => setInput(b.dataset.mode as "keyboard" | "guitar"));
    function setInput(m: "keyboard" | "guitar") {
      if (settings.answerInput === m) return;
      const running = phase === "asking" || phase === "feedback";
      settings.answerInput = m;
      if (m === "guitar") silence();
      app.save();
      if (m === "keyboard") gi.close();
      else if (!running) void withMic(() => {}); // level, gate and tuner work before the first question
      gi.clearError();
      renderInputControls();
      renderPicker();
      renderAutoControls();
      renderStatus();
      if (phase === "paused") card = undefined; // asked for the other input: resume with a fresh card
      if (!running) return renderStage();
      // the question on screen was asked for the other input: drop it without an attempt and ask anew
      stopAutoNext();
      gi.disarm();
      card = undefined;
      phase = "paused";
      renderStage();
      void withMic(nextQuestion);
    }

    /**
     * Alle Stellen on the guitar goes string by string (low E first): pitch alone cannot tell strings apart, and on
     * frets 0–12 the same pitch lies on up to three strings. The current string is the lowest one with an open place.
     */
    const currentString = (c: ZoneCard) => Math.min(...c.positions.filter((p) => !found.has(`${p.string}:${p.fret}`)).map((p) => p.string));
    function allNotePlayed(c: ZoneCard, midi: number, ms: number) {
      const cur = currentString(c);
      const spot = c.positions.find((p) => p.string === cur && !found.has(`${p.string}:${p.fret}`) && inst.strings[p.string] + p.fret === midi);
      if (spot) {
        found.add(`${spot.string}:${spot.fret}`);
        marks.push({ ...spot, kind: "correct" });
      } else if (midi % 12 === c.pc) {
        return; // the right name for another string or octave: it counts when its string comes
      } else {
        const fret = midi - inst.strings[cur];
        if (fret < c.from || fret > c.to) extraMisses++;
        else if (!zoneMisses.some((m) => m.string === cur && m.fret === fret)) {
          zoneMisses.push({ string: cur, fret });
          marks.push({ string: cur, fret, kind: "wrong" });
        }
      }
      if (found.size === c.positions.length) return answer(zoneMisses.length === 0 && extraMisses === 0, "", undefined, { input: "guitar", ms });
      gi.arm(shownAt, accepts()); // the next open places are the right notes now
      renderBoard();
    }

    /** One played note: decides a name → position card, or finds/misses a spot of a zone. */
    function onGuitarAnswer(a: GuitarAnswer) {
      if (!card) return;
      heardNotes.push(a.midi);
      const ms = Math.max(0, a.tMs - shownAt);
      if (card.dir === "name2pos") {
        const open = inst.strings[card.string];
        const fret = a.midi - open;
        const onString = fret >= 0 && fret <= inst.frets ? { string: card.string, fret } : undefined;
        return answer(card.frets.some((f) => open + f === a.midi), "", onString, { input: "guitar", ms });
      }
      if (card.dir === "allnote") return allNotePlayed(card, a.midi, ms);
      if (card.dir !== "zone") return;
      const z = card;
      const spot = z.positions.find((p) => inst.strings[p.string] + p.fret === a.midi);
      if (spot) {
        const key = `${spot.string}:${spot.fret}`;
        if (found.has(key)) return;
        found.add(key);
        marks.push({ ...spot, kind: "correct" });
        gi.arm(shownAt, accepts()); // the found spot no longer counts as the right note
      } else if (a.midi % 12 === z.pc) {
        return; // the right name in another octave lies outside the zone: ignored, like a click beside it
      } else {
        const inZone = positionsFor(inst, a.midi).filter((p) => p.fret >= z.from && p.fret <= z.to);
        if (!inZone.length) extraMisses++;
        for (const p of inZone)
          if (!zoneMisses.some((m) => m.string === p.string && m.fret === p.fret)) {
            zoneMisses.push(p);
            marks.push({ ...p, kind: "wrong" });
          }
      }
      if (found.size === z.positions.length) answer(zoneMisses.length === 0 && extraMisses === 0, "", undefined, { input: "guitar", ms });
      else renderBoard();
    }

    // keyboard answers must not go to a focused control (select type-ahead, number input)
    root.addEventListener("change", (e) => {
      const el = e.target as HTMLElement;
      if (!el.closest?.("[data-settings], .multi-pop")) el.blur?.(); // open popovers keep focus; closing them hands it back
    });

    for (const pc of ALL_NAMES) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = isNatural(pc) ? label(pc, "sharp") : `${label(pc, "sharp")}/${label(pc, "flat")}`;
      b.addEventListener("mousedown", (e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        if (phase === "asking" && byName(card)) answer(pc === card.pc, b.textContent!);
      });
      names.appendChild(b);
    }

    function renderStatus() {
      const u = getUnlocked(app.state, inst);
      // how far each type is unlocked, right where the types are chosen: "Bild → Name (14/78)"
      for (const el of root.querySelectorAll<HTMLElement>("[data-kind-count]")) {
        const k = el.dataset.kindCount as CardKind;
        el.textContent = ` (${unlockedIds(k).size}/${totals[k]})`;
      }
      renderChips();
      $("[data-stats]").innerHTML = lastLine; // built from our own strings and numbers only
      const order = unlockOrder(inst);
      const hints =
        mode === "learn"
          ? (["pos2name", "name2pos"] as Direction[])
              .filter((d) => u[d].length === order.length && [...unlockedIds(d)].every((id) => isSeated(stats(id), target(d))))
              .map((d) => tr.session.allSeatedHint(secs(target(d), 1), DIR_LABEL[d]))
          : [];
      $("[data-hint]").textContent = hints.join(" ");
    }

    function zoneClick(s: number, f: number) {
      if (!isArea(card) || f < card.from || f > card.to) return; // outside the zone: ignored
      const key = `${s}:${f}`;
      if (pitchClass(inst, s, f) === card.pc) {
        if (found.has(key)) return;
        found.add(key);
        marks.push({ string: s, fret: f, kind: "correct" });
      } else {
        if (zoneMisses.some((m) => m.string === s && m.fret === f)) return;
        zoneMisses.push({ string: s, fret: f });
        marks.push({ string: s, fret: f, kind: "wrong" });
      }
      tone(s, f);
      if (found.size === card.positions.length) answer(zoneMisses.length === 0, "");
      else renderBoard();
    }

    function renderBoard() {
      const click = (s: number, f: number) => {
        if (phase === "feedback" && lastViaGuitar) return correctLast(s, f);
        if (phase !== "asking" || guitar()) return;
        if (isArea(card)) return zoneClick(s, f);
        if (card?.dir !== "name2pos" || s !== card.string) return; // other strings ignored
        answer(card.frets.includes(f), "", { string: s, fret: f });
      };
      const hl =
        card?.dir === "name2pos" && phase !== "idle" ? card.string
        : card?.dir === "allnote" && guitar() && phase === "asking" ? currentString(card) // string by string on the guitar
        : undefined;
      const zone = isArea(card) && phase !== "idle" ? ([card.from, card.to] as [number, number]) : undefined;
      board.replaceChildren(renderFretboard(inst, { marks, highlightString: hl, zone, onFretClick: click }));
    }

    function posText(c: Card): string {
      if (isArea(c)) return `${label(c.pc, "sharp")} · ${tr.session.zoneRange(c.from, c.to)}`;
      const where = byName(c) ? tr.stringFret(stringNumber(inst, c.string), c.fret) : tr.string(stringNumber(inst, c.string));
      return `${label(c.pc, "sharp")} (${where})`;
    }

    function renderEval(kind: CardKind) {
      evaluated = true;
      // zones live on the name→position board, text → name on the position → name board
      const dir: Direction = kind === "zone" || kind === "allnote" ? "name2pos" : kind === "text2name" ? "pos2name" : kind;
      const u = getUnlocked(app.state, inst);
      const now = Date.now();
      const p = pool();
      let html = "";
      let ringAt: Position | null = null;
      if (mode === "learn") {
        const weights = p.map((c) => ({ id: c.id, w: cardWeight(stats(c.id), targetOf(c), now) }));
        for (const d of dirs()) {
          const o = outlook(inst, d, u[d], stats, target(d), weights);
          if (d === dir) ringAt = o.next;
          const next = o.next
            ? tr.session.nextPos(`${tr.stringFret(stringNumber(inst, o.next.string), o.next.fret)} (${label(pitchClass(inst, o.next.string, o.next.fret), "sharp")})`)
            : tr.session.allUnlocked;
          const shown = o.missing.slice(0, 8).map((m) => {
            const c = byId.get(m.cardId)!;
            return `<li>${posText(c)} · ${tr.confidence} ${confText(c)} · ${m.needed === null ? "–" : `≈ ${m.needed}`}</li>`;
          });
          const more = o.missing.length > 8 ? `<li>${tr.session.more(o.missing.length - 8)}</li>` : "";
          const when = !o.next
            ? ""
            : o.answers === null
              ? tr.session.whenUnknown
              : o.answers === 0
                ? tr.session.whenNext
                : tr.session.whenIn(o.answers);
          html += `<div class="outlook"><h2>${DIR_LABEL[d]}: ${tr.free(o.unlocked, o.total)}</h2>
            <div>${next}</div>
            ${o.missing.length ? `<div>${tr.session.missingHead}</div><ul>${shown.join("")}${more}</ul>` : `<div>${tr.session.allSolid}</div>`}
            <div>${when}</div></div>`;
        }
        if (kinds().includes("zone")) {
          const zoneIds = unlockedIds("zone");
          const zones = allCards.filter((c) => c.dir === "zone" && zoneIds.has(c.id));
          const weakest = [...zones].sort((a, b) => conf(a) - conf(b)).slice(0, 5);
          html += `<div class="outlook"><h2>${tr.session.zonesFree(zones.length, totals.zone)}</h2>
            ${weakest.length ? `<div>${tr.session.weakestZones}</div><ul>${weakest.map((c) => `<li>${posText(c)} · ${tr.confidence} ${confText(c)}</li>`).join("")}</ul>` : ""}</div>`;
        }
        if (kinds().includes("allnote")) {
          const ids = unlockedIds("allnote");
          const free = allCards.filter((c) => c.dir === "allnote" && ids.has(c.id));
          const weakest = [...free].sort((a, b) => conf(a) - conf(b)).slice(0, 5);
          html += `<div class="outlook"><h2>${tr.session.kinds.allnote}: ${tr.free(free.length, totals.allnote)}</h2>
            ${weakest.length ? `<div>${tr.session.weakest}</div><ul>${weakest.map((c) => `<li>${posText(c)} · ${tr.confidence} ${confText(c)}</li>`).join("")}</ul>` : ""}</div>`;
        }
      } else {
        const list = p.map((c) => `<li>${posText(c)} · ${kindLabel(c.dir)} · ${tr.confidence} ${confText(c)}</li>`);
        html = `<div class="outlook"><h2>${tr.session.weakest}</h2><ul>${list.join("")}</ul></div>`;
      }
      const board: HeatKind = kind === "text2name" ? "text2name" : dir; // text → name shows its own learning state
      evalEl.innerHTML = `<div class="outlooks">${html}</div><h2>${tr.session.overview(kindLabel(board))}</h2>`;
      const marks = heatMarks(inst, board, app.state).map((m) =>
        ringAt && m.string === ringAt.string && m.fret === ringAt.fret ? { ...m, ring: true } : m,
      );
      evalEl.append(
        renderFretboard(inst, {
          marks,
          onMarkHover: (m, ev) => (m ? popup.show(ev, `${board}:${m.string}:${m.fret}`, () => cardPopupHtml(inst, board, m, app.state)) : popup.hide()),
        }),
      );
    }

    function renderStage() {
      names.hidden = !(byName(card) && (phase === "asking" || phase === "feedback"));
      nextBtn.hidden = phase !== "feedback";
      pauseHint.hidden = phase !== "asking" && phase !== "feedback";
      evalEl.hidden = !(phase === "feedback" || (phase === "paused" && evaluated)); // a pause shows the last evaluation
      if (evalEl.hidden) popup.hide();
      const micError = gi.error();
      if (micError && (phase === "idle" || phase === "paused"))
        stage.innerHTML = `<div class="sub">${micError} · <a href="#/fortschritt/gitarre">${tr.session.guitarSetup}</a></div>`;
      else if (phase === "idle") stage.innerHTML = `<div class="sub">${pool().length ? `${kbd("Space")} ${tr.session.toStart}` : tr.session.nothingFree}</div>`;
      else if (phase === "paused") stage.innerHTML = `<div class="sub">${tr.session.paused} · ${kbd("Space")} ${tr.session.toResume}</div>`;
      else if (byName(card)) {
        const p = input.pending === 1 ? "♯ _" : input.pending === -1 ? "♭ _" : "?";
        const ask = card.dir === "text2name" ? `<div class="prompt" data-prompt>${prompt}</div>` : "";
        stage.innerHTML = `${ask}<div class="big">${phase === "asking" ? p : label(card.pc, "sharp")}</div>`;
      } else if (isArea(card)) {
        const where = card.dir === "allnote" ? tr.session.allRange : tr.session.zoneRange(card.from, card.to);
        stage.innerHTML = `<div class="big">${spelling}</div><div class="sub">${where}</div>`;
      } else if (card) {
        stage.innerHTML = `<div class="big">${spelling}</div><div class="sub">${tr.string(stringNumber(inst, card.string))}</div>`;
      }
    }

    /** What counts as the right note for the asked card: the window after a pluck prefers it (a brushed string). */
    function accepts(): (midi: number) => boolean {
      const c = card;
      if (c?.dir === "name2pos") return (m) => c.frets.some((f) => inst.strings[c.string] + f === m);
      if (c?.dir === "allnote") {
        const cur = currentString(c);
        // a right name anywhere wins the window too (and is then ignored), so a brushed neighbour string does not count
        return (m) => m % 12 === c.pc || c.positions.some((p) => p.string === cur && !found.has(`${p.string}:${p.fret}`) && inst.strings[p.string] + p.fret === m);
      }
      if (c?.dir === "zone") return (m) => c.positions.some((p) => !found.has(`${p.string}:${p.fret}`) && inst.strings[p.string] + p.fret === m);
      return () => false;
    }

    function ask() {
      if (!card) return;
      input = { pending: 0 };
      marks = card.dir === "pos2name" ? [{ string: card.string, fret: card.fret, kind: "target" }] : [];
      if (card.dir === "text2name") prompt = textPrompt(stringNumber(inst, card.string), card.fret, Math.random); // no mark: only the words
      found = new Set();
      zoneMisses = [];
      extraMisses = 0;
      heardNotes = [];
      phase = "asking";
      app.ping?.();
      renderStage();
      renderBoard();
      shownAt = performance.now();
      gi.arm(shownAt, accepts());
    }

    function nextQuestion() {
      silence();
      stopAutoNext();
      const p = pool();
      if (!p.length) return renderStage(); // nothing free for the chosen kinds: the stage says so
      // a forced repeat must still be unlocked and in an active direction
      const allowed = new Set(kinds().flatMap((k) => [...unlockedIds(k)]));
      card = selector.next(p, (c) => cardWeight(stats(c.id), targetOf(c), Date.now()), (id) => (allowed.has(id) ? byId.get(id) : undefined));
      spelling = isNatural(card.pc) ? label(card.pc, "sharp") : label(card.pc, Math.random() < 0.5 ? "sharp" : "flat");
      ask();
    }

    function answer(correct: boolean, given: string, clicked?: { string: number; fret: number }, via?: { input: "guitar"; ms: number }) {
      if (!card) return;
      gi.disarm();
      const ms = via?.ms ?? performance.now() - shownAt;
      lastCorrect = correct;
      app.ping?.();
      const maxMs = isArea(card) ? Math.max(MAX_MS, card.positions.length * MAX_MS_PER_PLACE) : MAX_MS;
      const rec = recordAttempt(stats(card.id), { ts: Date.now(), ms, correct, ...(via ? { input: via.input } : {}) }, maxMs);
      if (rec) app.state.cards[card.id] = rec;
      selector.report(card, correct, gapFor(pool()));
      if (mode === "learn" && (card.dir === "pos2name" || card.dir === "name2pos")) { // text → name unlocks nothing itself
        const u = getUnlocked(app.state, inst);
        const dir = card.dir;
        u[dir] = tryUnlock(inst, dir, u[dir], (id) => isSeated(stats(id), target(dir)));
      }
      app.save();
      lastViaGuitar = !!via && !!rec; // an answer not recorded (over MAX_MS) has nothing to correct
      lastClicked = clicked;
      heardAt = via ? clicked : undefined;
      lastCorrected = false;
      showResult(correct, ms, given, clicked, !!via);
      startAutoNext(correct);
      if (!via) answerTone(card, correct, clicked);
    }
    /** Name answers sound the asked place; a click sounds itself and, when wrong, the asked place 0.4 s later. */
    function answerTone(c: Card, correct: boolean, clicked?: { string: number; fret: number }) {
      if (byName(c)) return tone(c.string, c.fret);
      if (c.dir !== "name2pos" || !clicked) return;
      tone(clicked.string, clicked.fret);
      if (!correct && settings.sound && !guitar())
        rightToneTimer = setTimeout(() => tone(c.string, Math.min(...c.frets)), RIGHT_TONE_DELAY_MS);
    }

    /** Marks, result line and evaluation for the answer just given or corrected. */
    function showResult(correct: boolean, ms: number, given: string, clicked: { string: number; fret: number } | undefined, played: boolean) {
      if (!card) return;
      const pc = card.pc;
      marks = [];
      inst.strings.forEach((_, s) => {
        for (let f = 0; f <= inst.frets; f++) if (pitchClass(inst, s, f) === pc) marks.push({ string: s, fret: f, kind: "same" });
      });
      if (isArea(card)) {
        for (const pos of card.positions) marks.push({ ...pos, kind: "correct" });
        for (const m of zoneMisses) marks.push({ ...m, kind: "wrong" });
      } else {
        const right = card.dir === "name2pos" ? card.frets : [card.fret];
        for (const f of right) marks.push({ string: card.string, fret: f, kind: "correct" });
        if (!correct && clicked) marks.push({ ...clicked, kind: "wrong" });
      }

      const c = confidence(stats(card.id), targetOf(card));
      lastLine = `<span class="result-icon ${correct ? "ok" : "bad"}">${correct ? ICON.check : ICON.cross}</span> ${secs(ms)} · ${tr.confidence} ${num(c, 2)}${
        !correct && given ? ` · ${tr.session.yourAnswer}: ${given}` : ""
      }${played ? ` · ${heardText(card)}` : ""}${lastCorrected ? ` · ${correctedText(card)}` : ""}`;
      phase = "feedback";
      $<HTMLElement>("[data-correct-hint]").hidden = !played;
      renderEval(card.dir);
      renderStage();
      renderBoard();
      renderStatus();
    }

    /**
     * The microphone misheard: a click says where it was really played. name2pos: a spot on the asked string,
     * judged like a click; zone: a red spot drops that miss. The time stays, the attempt is marked corrected,
     * the timer stops for good, and an unlock may follow but never a lock.
     */
    function correctLast(s: number, f: number) {
      if (!card) return;
      const c = card;
      let correct: boolean;
      if (c.dir === "name2pos") {
        if (s !== c.string) return;
        correct = c.frets.includes(f);
        lastClicked = { string: s, fret: f };
      } else if (isArea(c)) {
        const i = zoneMisses.findIndex((m) => m.string === s && m.fret === f);
        if (i < 0) return;
        zoneMisses.splice(i, 1);
        correct = zoneMisses.length === 0 && extraMisses === 0;
      } else return;
      const st = stats(c.id);
      const last = st?.attempts.at(-1);
      if (!st || !last || last.input !== "guitar") return;
      app.state.cards[c.id] = {
        ...st,
        attempts: [...st.attempts.slice(0, -1), { ...last, correct, corrected: true }],
        wrong: st.wrong + (last.correct === correct ? 0 : correct ? -1 : 1),
      };
      if (last.correct !== correct) selector.revise(c, correct, gapFor(pool()));
      if (mode === "learn" && c.dir === "name2pos") {
        const u = getUnlocked(app.state, inst);
        u.name2pos = tryUnlock(inst, "name2pos", u.name2pos, (id) => isSeated(stats(id), target("name2pos")));
      }
      stopAutoNext();
      lastCorrect = correct;
      lastCorrected = true;
      app.save();
      showResult(correct, last.ms, "", lastClicked, true);
    }

    /** "heard A₂ (string 5, fret 0)" for a name → position card, the heard notes in order for a zone. */
    function heardText(c: Card): string {
      if (isArea(c)) return tr.session.heardList(heardNotes.map(noteHtml).join(", "));
      const last = heardNotes.at(-1);
      if (last === undefined) return "";
      return tr.session.heard(noteHtml(last), heardAt ? tr.stringFret(stringNumber(inst, heardAt.string), heardAt.fret) : "");
    }
    /** "corrected: string 6, fret 5" — where it was really played, next to what was heard. */
    function correctedText(c: Card): string {
      return c.dir === "name2pos" && lastClicked
        ? `${tr.session.corrected}: ${tr.stringFret(stringNumber(inst, lastClicked.string), lastClicked.fret)}`
        : tr.session.corrected;
    }

    function pause() {
      silence();
      gi.disarm();
      stopAutoNext();
      app.pauseTracking?.();
      const answered = phase === "feedback";
      if (answered) card = undefined; // already answered: resume with a fresh card
      phase = "paused";
      if (!answered) marks = []; // paused while asking: no hint on the board; an answer keeps its marks to read
      renderStage();
      renderBoard();
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !pickPop.hidden) {
        e.preventDefault();
        openPicker(false);
        pickBtn.focus();
        return;
      }
      if (e.key === "Escape" && !settingsPop.hidden) {
        e.preventDefault();
        openSettings(false);
        settingsBtn.focus();
        return;
      }
      if ((e.target as HTMLElement)?.closest?.("input, select")) return;
      if (MODIFIERS.has(e.key)) return;
      if ((e.key === "p" || e.key === "P") && (phase === "asking" || phase === "feedback")) {
        e.preventDefault();
        if (!e.repeat) pause();
        return;
      }
      if (phase === "feedback") {
        // only Space (next) and Esc (end) act while waiting for confirmation
        if (e.key === " ") {
          e.preventDefault();
          if (!e.repeat) nextQuestion();
        } else if (e.key === "Escape") end();
        return;
      }
      if (e.key === " ") {
        e.preventDefault();
        if (e.repeat) return;
        if (phase === "idle") void withMic(nextQuestion);
        else if (phase === "paused") void withMic(() => (card ? ask() : nextQuestion()));
        // a second Space right after confirming is a bounce, not a request to pause
        else if (phase === "asking" && performance.now() - shownAt > SPACE_BOUNCE_MS) pause();
        return;
      }
      if (phase === "asking" && byName(card)) {
        const r = parseKey(input, { key: e.key, shiftKey: e.shiftKey, repeat: e.repeat, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey }, currentNaming());
        if (r.handled) {
          e.preventDefault();
          input = r.state;
          if (r.answer) answer(r.answer.pc === card.pc, r.answer.label);
          else renderStage();
          return;
        }
      }
      if (e.key === "Escape" && (phase === "asking" || phase === "paused")) end();
    }

    function end() {
      silence();
      evaluated = false;
      gi.disarm();
      stopAutoNext();
      app.pauseTracking?.();
      phase = "idle";
      card = undefined;
      marks = [];
      renderStage();
      renderBoard();
    }

    function onVisibility() {
      if (document.visibilityState === "hidden" && (phase === "asking" || phase === "feedback")) pause();
    }

    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    renderInputControls();
    if (guitar()) void withMic(() => {}); // tune and check the input before starting
    renderStage();
    renderBoard();
    renderStatus();

    return () => {
      disposed = true;
      clearTimeout(rightToneTimer);
      voice.dispose();
      gi.dispose();
      stopAutoNext();
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("click", onSettingsOutside);
    };
  };
}
