import { type AudioInput, InputError, listInputs, openInput } from "../audio/input";
import { NoteTracker } from "../audio/note-tracker";
import { openSaved } from "../audio/open-saved";
import { nearestOpenString, positionsFor, rmsDb } from "../audio/pitch";
import { INSTRUMENTS } from "../core/instrument";
import type { Page } from "../main";
import { renderFretboard, stringName } from "./fretboard";
import { label, t } from "./i18n";
import { ICON } from "./icons";
import { header } from "./progress";
import { createGateMeter } from "./gate-meter";
import { version } from "../../package.json";

export type GuitarDeps = {
  openInput: typeof openInput;
  listInputs: typeof listInputs;
  raf: (cb: (t: number) => void) => number;
  caf: (id: number) => void;
};

const LEVEL_FLOOR_DB = -60;
const CLIP_DB = -1;
const TUNED_CENTS = 5;
const NEEDLE_FRAMES = 4; // the needle shows the mean of the last few frames
const DETECTIONS_KEPT = 10;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export type ReportData = {
  date: Date;
  version: string;
  userAgent: string;
  deviceLabel: string | null;
  requested: number | null;
  channels: number | null;
  channel: number;
  filters: AudioInput["filters"] | null;
  sampleRate: number | null;
  baseLatency: number | null;
  outputLatency: number | null;
  detections: number[];
  peaks: number[];
  lastError: string | null;
  gateDb: number;
};

/** Plain text for someone whose guitar input does not work: one line per fact, "–" when unknown. */
export function buildReport(r: ReportData): string {
  const tr = t();
  const tp = tr.guitar.report;
  const dash = (v: unknown) => (v === null || v === undefined ? "–" : String(v));
  const ms = (s: number | null) => (s === null ? "–" : `${Math.round(s * 1000)} ms`);
  const flag = (v: boolean | undefined) => (v === false ? tp.off : v === true ? tp.on : tp.unknown);
  const f = r.filters;
  return [
    `NoteLearner ${r.version} – ${tp.title}`,
    `${tp.date}: ${r.date.toLocaleString(tr.locale)}`,
    `${tp.browser}: ${r.userAgent}`,
    `${tp.device}: ${dash(r.deviceLabel)}`,
    tp.channels(dash(r.channels), dash(r.requested), r.channel),
    `${tp.filters}: ${f ? `${tr.guitar.echo} ${flag(f.echoCancellation)}, ${tr.guitar.noise} ${flag(f.noiseSuppression)}, ${tr.guitar.agc} ${flag(f.autoGainControl)}` : "–"}`,
    `${tp.rate}: ${r.sampleRate === null ? "–" : `${r.sampleRate} Hz`}`,
    tp.latency(ms(r.baseLatency), ms(r.outputLatency)),
    `${tp.detections}: ${r.detections.length ? `${r.detections.join(", ")} ms · ${tp.median} ${median(r.detections)} ms` : "–"}`,
    `${tp.peaks}: ${r.peaks.length ? r.peaks.map((p, i) => `${i + 1}: ${Number.isFinite(p) ? `${Math.round(p)} dB` : "–"}`).join(" · ") : "–"}`,
    `${tp.gate}: ${r.gateDb < 0 ? "−" : ""}${Math.abs(r.gateDb)} dB`,
    `${tp.lastError}: ${dash(r.lastError)}`,
  ].join("\n");
}

/** What the report needs from a running test. */
export type TestState = {
  input: AudioInput | null;
  /** The facts of the last opened input; kept after Stop so the report still has them. */
  last: AudioInput | null;
  detections: number[];
  peaks: number[];
  lastError: string | null;
};

/**
 * Progress › Guitar: input, level per channel, the heard note with a tuner, its places on the neck
 * and the numbers that tell whether guitar input works in this browser.
 */
export function createGuitarTestPage(deps: Partial<GuitarDeps> = {}): Page {
  const d: GuitarDeps = {
    openInput,
    listInputs,
    raf: (cb) => requestAnimationFrame(cb),
    caf: (id) => cancelAnimationFrame(id),
    ...deps,
  };
  return (root, app) => {
    const tr = t();
    const tg = tr.guitar;
    const cfg = app.state.settings.input;
    const inst = INSTRUMENTS.find((i) => i.id === app.state.settings.instrumentId) ?? INSTRUMENTS[0];
    const st: TestState = { input: null, last: null, detections: [], peaks: [], lastError: null };
    let opening = false;
    let disposed = false;
    let frameId: number | null = null;
    let tracker: NoteTracker | null = null;
    let bufs: Float32Array<ArrayBuffer>[] = [];
    let cents: number[] = [];
    let shown: number | null | undefined; // the note the board shows; undefined = not drawn yet

    root.innerHTML = `${header("guitar")}
      <section class="gt">
        <div class="gt-input">
          <label class="pick">${tg.device} <select data-device><option value="">${tg.defaultDevice}</option></select></label>
          <label class="pick">${tg.channel} <select data-channel><option value="1">1</option></select></label>
          <button type="button" class="primary" data-start>${tg.start}</button>
        </div>
        <div class="gt-levels" data-levels aria-label="${tg.levels}"></div>
        <div class="gt-gate meter-row" data-gate-row><span data-gate-ch></span><span class="meter-slot" data-gate-slot></span><span class="meter-gate" data-gate-label></span></div>
        <div class="gt-tuner">
          <div class="gt-readout"><span class="gt-note" data-note>–</span><span class="gt-cents" data-cents></span></div>
          <div class="gt-scale" aria-hidden="true"><span class="gt-mid"></span><span class="gt-needle" data-needle data-idle></span></div>
          <div class="gt-strings" data-strings>${inst.strings.map((_, s) => `<span data-open="${s}">${stringName(inst, s)}</span>`).join("")}</div>
        </div>
        <div class="gt-board">
          <p class="gt-status" data-status role="status">${tg.idle}</p>
          <div data-board></div>
        </div>
        <div class="gt-metrics">
          <span data-detect>${tg.notYet}</span>
          <span data-rate></span>
          <span data-latency></span>
          <span data-channels></span>
          <span data-filters></span>
        </div>
        <div class="gt-report">
          <button type="button" data-copy>${tg.copy}</button>
          <textarea data-report readonly hidden rows="11"></textarea>
        </div>
      </section>`;
    const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
    const btn = $<HTMLButtonElement>("[data-start]");
    const devSel = $<HTMLSelectElement>("[data-device]");
    const chSel = $<HTMLSelectElement>("[data-channel]");
    const needle = $("[data-needle]");
    const setStatus = (text: string) => ($("[data-status]").textContent = text);

    const gateLabel = $("[data-gate-label]");
    const gateMeter = createGateMeter({
      gateDb: cfg.gateDb,
      label: t().session.gateLabel,
      levelLabel: t().session.levelLabel,
      onGate: (db, done) => {
        cfg.gateDb = db;
        tracker?.setGate(db);
        gateLabel.textContent = t().session.gate(db);
        if (done) app.save();
      },
    });
    $("[data-gate-slot]").append(gateMeter.el);
    gateLabel.textContent = t().session.gate(cfg.gateDb);
    const renderGateChannel = () => ($("[data-gate-ch]").textContent = `${tg.channel} ${cfg.channel}`);
    renderGateChannel();

    const drawBoard = (midi: number | null) => {
      if (midi === shown) return;
      shown = midi;
      const marks = midi === null ? [] : positionsFor(inst, midi).map((p) => ({ ...p, kind: "target" as const }));
      $("[data-board]").replaceChildren(renderFretboard(inst, { marks }));
    };
    drawBoard(null);

    const fillDevices = (list: { deviceId: string; label: string }[]) => {
      if (disposed) return;
      const opts = list.filter((x) => x.label).map((x) => `<option value="${esc(x.deviceId)}">${esc(x.label)}</option>`);
      devSel.innerHTML = `<option value="">${tg.defaultDevice}</option>${opts.join("")}`;
      devSel.value = list.some((x) => x.deviceId === cfg.deviceId && x.label) ? (cfg.deviceId ?? "") : "";
    };
    d.listInputs().then(fillDevices, () => {});

    const errorText = (e: InputError) => (e.kind === "other" ? tg.errors.other(e.message) : tg.errors[e.kind]);

    const showIdle = () => {
      $("[data-note]").textContent = "–";
      $("[data-cents]").textContent = "";
      needle.setAttribute("data-idle", "");
      needle.removeAttribute("data-tuned");
      for (const el of root.querySelectorAll("[data-open]")) el.removeAttribute("aria-current");
      drawBoard(null);
    };

    function stop() {
      if (frameId !== null) d.caf(frameId);
      frameId = null;
      st.input?.close();
      st.input = null;
      tracker = null;
      gateMeter.setLevel(-Infinity);
      for (const f of root.querySelectorAll<HTMLElement>(".gt-level-fill")) f.style.width = "0%"; // no frozen last value
      btn.textContent = tg.start;
      if (!disposed) showIdle();
    }

    async function start() {
      if (opening || st.input) return;
      opening = true;
      btn.disabled = true;
      setStatus("");
      let inp: AudioInput | null = null;
      const asked = cfg.deviceId; // another device chosen while the browser asks: that one wins
      try {
        const r = await openSaved(d, cfg, () => disposed);
        inp = r.input;
        if (r.fallbackLabel) setStatus(tg.fallback(r.fallbackLabel));
      } catch (e) {
        const err = e instanceof InputError ? e : new InputError("other", String(e));
        st.lastError = `${err.kind}: ${err.message}`;
        if (!disposed) setStatus(errorText(err));
      } finally {
        opening = false;
        btn.disabled = false;
      }
      if (!inp) return;
      if (cfg.deviceId !== asked && !disposed) {
        inp.close();
        return void start();
      }
      st.input = inp;
      st.last = inp;
      inp.onEnded(() => {
        st.lastError = "ended";
        stop();
        setStatus(tg.ended);
      });
      if (cfg.channel > inp.channels) cfg.channel = 1;
      cfg.deviceId = inp.deviceId;
      cfg.deviceLabel = inp.deviceLabel;
      app.save();
      d.listInputs().then(fillDevices, () => {}); // names are visible only after the permission
      chSel.innerHTML = Array.from({ length: inp.channels }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join("");
      chSel.value = String(cfg.channel);
      $("[data-levels]").innerHTML = Array.from({ length: inp.channels }, (_, i) =>
        `<span class="gt-level" data-level="${i + 1}"><span class="gt-level-n">${i + 1}</span><span class="gt-level-bar"><span class="gt-level-fill"></span></span></span>`).join("");
      st.peaks = Array(inp.channels).fill(-Infinity);
      bufs = Array.from({ length: inp.channels }, () => new Float32Array(inp.bufferSize));
      const ms = (s: number | null) => (s === null ? "–" : `${Math.round(s * 1000)} ms`);
      $("[data-rate]").textContent = `${tg.rate} ${inp.sampleRate} Hz`;
      $("[data-latency]").textContent = `${tg.latency} ${ms(inp.baseLatency)} / ${ms(inp.outputLatency)}`;
      $("[data-channels]").textContent = tg.channels(inp.channels, inp.requestedChannels);
      const f = inp.filters;
      const tp = tg.report;
      const flag = (name: string, on: boolean | undefined) =>
        on === true ? `<span class="gt-flag bad" title="${tg.filterOn}" aria-label="${name} ${tp.on}">${name} ${ICON.cross}</span>`
        : on === false ? `<span class="gt-flag ok" aria-label="${name} ${tp.off}">${name} ${ICON.check}</span>`
        : `<span class="gt-flag" aria-label="${name} ${tp.unknown}">${name} –</span>`;
      $("[data-filters]").innerHTML = `${tg.filters} ${flag(tg.echo, f.echoCancellation)} ${flag(tg.noise, f.noiseSuppression)} ${flag(tg.agc, f.autoGainControl)}`;
      if ([f.echoCancellation, f.noiseSuppression, f.autoGainControl].includes(true))
        setStatus([$("[data-status]").textContent, tg.filterOn].filter(Boolean).join(" · ")); // visible, not only a tooltip
      tracker = new NoteTracker(inp.sampleRate, cfg.gateDb);
      renderGateChannel();
      cents = [];
      btn.textContent = tg.stop;
      frameId = d.raf(frame);
    }

    function frame(time: number) {
      const inp = st.input;
      if (!inp || !tracker) return;
      const levels = root.querySelectorAll<HTMLElement>("[data-level]");
      bufs.forEach((buf, i) => {
        inp.read(i, buf);
        const db = rmsDb(buf);
        st.peaks[i] = Math.max(st.peaks[i], db);
        if (i === cfg.channel - 1) gateMeter.setLevel(db);
        const el = levels[i];
        if (!el) return;
        const pct = Math.max(0, Math.min(1, (db - LEVEL_FLOOR_DB) / -LEVEL_FLOOR_DB)) * 100;
        (el.querySelector(".gt-level-fill") as HTMLElement).style.width = `${pct}%`;
        el.toggleAttribute("data-clip", db >= CLIP_DB);
      });
      const nf = tracker.frame(bufs[cfg.channel - 1] ?? bufs[0], time);
      if (nf.detectionMs !== null) {
        st.detections = [...st.detections, Math.round(nf.detectionMs)].slice(-DETECTIONS_KEPT);
        $("[data-detect]").textContent = tg.detected(st.detections.at(-1)!, median(st.detections));
      }
      if (nf.stable === null || nf.cents === null) {
        // a pluck restarts the tracker's 3 frames: keep the shown note while the string still sounds, no flicker
        if (nf.db < cfg.gateDb || shown === null) {
          cents = [];
          showIdle();
        }
      } else {
        const midi = nf.stable;
        $("[data-note]").innerHTML = `${label(midi % 12, "sharp")}<sub>${Math.floor(midi / 12) - 1}</sub>`;
        cents = [...cents, nf.cents].slice(-NEEDLE_FRAMES);
        const c = Math.round(cents.reduce((a, b) => a + b, 0) / cents.length);
        $("[data-cents]").textContent = tg.cents(c);
        needle.removeAttribute("data-idle");
        needle.style.transform = `translateX(${c}%)`;
        needle.toggleAttribute("data-tuned", Math.abs(c) <= TUNED_CENTS);
        const near = nearestOpenString(inst, midi);
        for (const el of root.querySelectorAll("[data-open]")) el.toggleAttribute("aria-current", el.getAttribute("data-open") === String(near));
        drawBoard(midi);
      }
      frameId = d.raf(frame);
    }

    const copyBtn = $<HTMLButtonElement>("[data-copy]");
    copyBtn.addEventListener("click", async () => {
      const inp = st.last;
      const text = buildReport({
        date: new Date(),
        version,
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "–",
        deviceLabel: inp?.deviceLabel ?? cfg.deviceLabel,
        requested: inp?.requestedChannels ?? null,
        channels: inp?.channels ?? null,
        channel: cfg.channel,
        filters: inp?.filters ?? null,
        sampleRate: inp?.sampleRate ?? null,
        baseLatency: inp?.baseLatency ?? null,
        outputLatency: inp?.outputLatency ?? null,
        detections: st.detections,
        peaks: st.peaks,
        lastError: st.lastError,
        gateDb: cfg.gateDb,
      });
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = tg.copied;
        setTimeout(() => (copyBtn.textContent = tg.copy), 2000);
      } catch {
        // no clipboard (file://, permissions): show the text to copy by hand
        const area = $<HTMLTextAreaElement>("[data-report]");
        area.value = text;
        area.hidden = false;
        area.select();
      }
    });
    btn.addEventListener("click", () => {
      if (!st.input) return void start();
      stop();
      setStatus(tg.stopped);
    });
    chSel.addEventListener("change", () => {
      cfg.channel = Number(chSel.value);
      tracker?.reset();
      renderGateChannel();
      app.save();
    });
    devSel.addEventListener("change", () => {
      cfg.deviceId = devSel.value || null;
      cfg.deviceLabel = devSel.value ? devSel.selectedOptions[0]?.textContent ?? null : null;
      app.save();
      if (st.input) {
        stop();
        void start();
      }
    });

    return () => {
      disposed = true;
      stop();
    };
  };
}

export const guitarTestPage: Page = createGuitarTestPage();
