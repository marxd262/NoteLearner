import { type GuitarAnswer, GuitarAnswers } from "../audio/guitar-answers";
import { type AudioInput, InputError } from "../audio/input";
import { openSaved } from "../audio/open-saved";
import type { App } from "../main";
import { createGateMeter } from "./gate-meter";
import type { GuitarDeps } from "./guitar-test";
import { label, t } from "./i18n";

/** A₂: the octave as subscript digits, so mono lines stay one tidy run of text. */
export const noteText = (midi: number) =>
  `${label(midi % 12, "sharp")}${String(Math.floor(midi / 12) - 1).replace(/[0-9-]/g, (ch) => "₀₁₂₃₄₅₆₇₈₉"[Number(ch)] ?? "₋")}`;

export type GuitarInput = {
  /** The quiet meter row: signal dot, device, level with gate, gate value, mini tuner. */
  row: HTMLElement;
  /** Opens the saved input once (a call while it opens replaces what runs afterwards), then runs `then`. */
  open(then?: () => void): Promise<void>;
  close(): void;
  isOpen(): boolean;
  /** Why the input is not open: an open error or "device disconnected"; null if fine. */
  error(): string | null;
  clearError(): void;
  arm(shownAt: number, accepts: (midi: number) => boolean): void;
  disarm(): void;
  setShown(on: boolean): void;
  dispose(): void;
};

/**
 * The guitar input shared by Karten and the drill: opening (by name if the id changed), the frame loop, the meter
 * row with its gate, the mini tuner (it holds the note through a re-pluck and averages the cents) and the answers.
 */
export function createGuitarInput(opts: {
  app: App;
  deps: GuitarDeps;
  /** Whether guitar is still wanted; an input that arrives after this turned false is closed at once. */
  isWanted: () => boolean;
  onAnswer: (a: GuitarAnswer) => void;
  onFrame?: (tMs: number) => void;
  onState?: (kind: "opened" | "error" | "ended") => void;
}): GuitarInput {
  const { app, deps: d } = opts;
  const cfg = app.state.settings.input;
  const tr = t();
  let mic: AudioInput | null = null;
  let answers: GuitarAnswers | null = null;
  let buf = new Float32Array(2048);
  let frameId: number | null = null;
  let opening = false;
  let afterOpen: (() => void) | null = null;
  let err: string | null = null;
  let disposed = false;
  let tunerMidi: number | null = null;
  let tunerCents: number[] = [];

  const row = document.createElement("div");
  row.className = "meter-row";
  row.setAttribute("data-meter", "");
  row.innerHTML = `<span class="signal" data-signal></span><span class="meter-dev" data-guitar-device></span>
    <span class="meter-slot" data-gate-slot></span>
    <span class="meter-gate" data-gate-label></span>
    <span class="tuner" data-tuner><b data-tuner-note></b><span class="tuner-scale"><span class="tuner-mark" data-tuner-mark hidden></span></span><span class="tuner-cents" data-tuner-cents></span></span>`;
  const $ = <T extends HTMLElement>(sel: string) => row.querySelector<T>(sel)!;
  const gateLabel = $("[data-gate-label]");
  const gateMeter = createGateMeter({
    gateDb: cfg.gateDb,
    label: tr.session.gateLabel,
    levelLabel: tr.session.levelLabel,
    onGate: (db, done) => {
      cfg.gateDb = db;
      answers?.setGate(db);
      gateLabel.textContent = tr.session.gate(db);
      if (done) app.save();
    },
  });
  $("[data-gate-slot]").append(gateMeter.el);
  gateLabel.textContent = tr.session.gate(cfg.gateDb);

  let tunerShown = "";
  function renderTuner(midi: number | null, cents: number | null) {
    if (`${midi}|${cents}` === tunerShown) return; // silence repeats every frame: write only on change
    tunerShown = `${midi}|${cents}`;
    const mark = $("[data-tuner-mark]");
    const on = midi !== null && cents !== null;
    $("[data-tuner-note]").textContent = on ? noteText(midi) : "";
    $("[data-tuner-cents]").textContent = on ? `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${Math.abs(cents)} ct` : "";
    mark.hidden = !on;
    if (on) mark.style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
    mark.toggleAttribute("data-tuned", on && Math.abs(cents) <= 5);
  }

  function frame(time: number) {
    if (!mic || !answers) return;
    mic.read(cfg.channel - 1, buf);
    const { note, answer } = answers.frame(buf, time);
    $("[data-signal]").toggleAttribute("data-on", note.db >= cfg.gateDb);
    gateMeter.setLevel(note.db);
    if (note.stable !== null && note.cents !== null) {
      if (note.stable !== tunerMidi) tunerCents = [];
      tunerMidi = note.stable;
      tunerCents = [...tunerCents, note.cents].slice(-4);
      renderTuner(tunerMidi, Math.round(tunerCents.reduce((a, b) => a + b, 0) / tunerCents.length));
    } else if (note.db < cfg.gateDb) {
      tunerMidi = null; // a re-pluck resets the tracker for a few frames: keep the note while the string sounds
      tunerCents = [];
      renderTuner(null, null);
    }
    opts.onFrame?.(time);
    if (answer) opts.onAnswer(answer);
    if (mic) frameId = d.raf(frame);
  }

  function close() {
    if (frameId !== null) d.caf(frameId);
    frameId = null;
    mic?.close();
    mic = null;
    answers = null;
    $("[data-signal]").removeAttribute("data-on");
    $("[data-guitar-device]").textContent = "";
    gateMeter.setLevel(-Infinity);
    renderTuner(null, null);
  }

  async function open(then: () => void = () => {}) {
    if (mic) return then();
    if (opening) {
      afterOpen = then; // e.g. Space while the input opens: that runs once it is ready
      return;
    }
    opening = true;
    afterOpen = then;
    try {
      const r = await openSaved(d, cfg, () => disposed || !opts.isWanted());
      if (!r.input) return;
      const m = r.input;
      mic = m;
      err = null;
      answers = new GuitarAnswers(m.sampleRate, { gateDb: cfg.gateDb });
      buf = new Float32Array(m.bufferSize);
      if (cfg.channel > m.channels) cfg.channel = 1;
      cfg.deviceId = m.deviceId;
      cfg.deviceLabel = m.deviceLabel;
      app.save();
      m.onEnded(() => {
        close();
        err = t().guitar.ended;
        opts.onState?.("ended");
      });
      $("[data-guitar-device]").textContent = r.fallbackLabel ? `${m.deviceLabel} · ${t().guitar.fallback(r.fallbackLabel)}` : m.deviceLabel;
      frameId = d.raf(frame);
    } catch (e) {
      const ie = e instanceof InputError ? e : new InputError("other", String(e));
      err = ie.kind === "other" ? t().guitar.errors.other(ie.message) : t().guitar.errors[ie.kind];
      afterOpen = null;
      if (!disposed) opts.onState?.("error");
      return;
    } finally {
      opening = false;
    }
    opts.onState?.("opened");
    const next = afterOpen;
    afterOpen = null;
    if (!disposed) next?.();
  }

  return {
    row,
    open,
    close,
    isOpen: () => mic !== null,
    error: () => err,
    clearError: () => (err = null),
    arm: (shownAt, accepts) => answers?.arm(shownAt, accepts),
    disarm: () => answers?.disarm(),
    setShown: (on) => row.classList.toggle("is-off", !on),
    dispose() {
      disposed = true;
      close();
    },
  };
}
