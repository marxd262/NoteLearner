// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AudioInput } from "../audio/input";
import { tone } from "../audio/test-signals";
import { type AppState, defaultState } from "../core/store";
import { createDrillPage } from "./drill";
import { sessionPage } from "./session";

// these tests play several seconds of audio frame by frame through pitch detection: ~2 s locally, 3× that on CI runners
vi.setConfig({ testTimeout: 20_000 });

const flush = () => new Promise((r) => setTimeout(r, 0));
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const quiet = new Float32Array(2048);

/** Metronome context on a clock the test drives; its output timestamp maps context seconds to ms 1:1000. */
function fakeCtx() {
  const ctx = {
    currentTime: 0,
    state: "running",
    destination: {},
    close: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    createOscillator: () => ({ frequency: {}, connect: (x: unknown) => x, start() {}, stop() {} }),
    createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x }),
    getOutputTimestamp: () => ({ contextTime: ctx.currentTime, performanceTime: ctx.currentTime * 1000 }),
  };
  return ctx;
}

let frames: ((t: number) => void)[] = [];
let signalAt: (tMs: number) => Float32Array = () => quiet;
let nowMs = 0;

function fakeInput() {
  let ended: (() => void) | undefined;
  const inp: AudioInput & { end(): void } = {
    sampleRate: 48000, bufferSize: 2048, channels: 1, requestedChannels: 32, deviceId: "helix", deviceLabel: "Line 6 Helix",
    filters: {}, baseLatency: null, outputLatency: null,
    read: (_c, out) => out.set(signalAt(nowMs)),
    onEnded: (cb) => (ended = cb),
    close: vi.fn(),
    end: () => ended?.(),
  };
  return inp;
}

function deps(input = fakeInput()) {
  frames = [];
  return {
    input,
    openInput: vi.fn(async () => input),
    listInputs: vi.fn(async () => []),
    raf: vi.fn((cb: (t: number) => void) => frames.push(cb)),
    caf: vi.fn(),
  };
}

let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  signalAt = () => quiet;
  nowMs = 0;
});

function mount(patch: (s: AppState) => void = () => {}, d = deps()) {
  const state = defaultState();
  state.settings.answerInput = "guitar";
  state.settings.drill.step = 2;
  patch(state);
  const app = { state, save: vi.fn(() => true) };
  const ctx = fakeCtx();
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = createDrillPage(() => ctx as unknown as AudioContext, d)(root, app);
  return { root, app, ctx, d };
}
const tickFrame = () => frames.shift()?.(nowMs);

describe("drill: input switch, meter row, microphone", () => {
  it("the switch sets the shared input setting; Karten follows it", async () => {
    const { root, app } = mount((s) => (s.settings.answerInput = "keyboard"));
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    expect(app.state.settings.answerInput).toBe("guitar");
    cleanup?.();
    const r2 = document.createElement("div");
    document.body.replaceChildren(r2);
    cleanup = sessionPage("learn", deps())(r2, app);
    expect(r2.querySelector('[data-input-mode] button[data-mode="guitar"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  it("with guitar the microphone opens before Space and the tuner shows the played note", async () => {
    const { root, d } = mount();
    await flush();
    await flush();
    expect(d.openInput).toHaveBeenCalledTimes(1);
    signalAt = () => tone(110);
    for (let i = 0; i < 6; i++) {
      nowMs += 16;
      tickFrame();
    }
    expect(root.querySelector("[data-tuner-note]")!.textContent).toBe("A₂");
  });

  it("without guitar the meter row is there but invisible", () => {
    const { root, d } = mount((s) => (s.settings.answerInput = "keyboard"));
    expect(root.querySelector("[data-meter]")!.classList.contains("is-off")).toBe(true);
    expect(d.openInput).not.toHaveBeenCalled();
  });

  it("leaving the page stops the metronome and the microphone; no timer or frame is left", async () => {
    const { d } = mount();
    await flush();
    await flush();
    vi.useFakeTimers();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); // start the metronome
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    cleanup?.();
    cleanup = undefined;
    expect(d.input.close).toHaveBeenCalled();
    expect(d.caf).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

// ---------- playing along with the metronome ----------
import { noteLabel } from "../core/instrument";
const NAME_TO_PC = new Map<string, number>();
for (let pc = 0; pc < 12; pc++) for (const p of ["sharp", "flat"] as const) NAME_TO_PC.set(noteLabel(pc, p, "en"), pc);
const OPEN = [40, 45, 50, 55, 59, 64];
/** What the drill asks right now, read from the page. */
function asked(root: HTMLElement): { midi: number; string: number; fret: number } | null {
  const note = root.querySelector("[data-note]")!.textContent!;
  const m = /Saite (\d)/.exec(root.querySelector("[data-string]")!.textContent!);
  if (!m || !NAME_TO_PC.has(note)) return null;
  const string = 6 - Number(m[1]);
  const fret = (NAME_TO_PC.get(note)! - (OPEN[string] % 12) + 12) % 12;
  return { midi: OPEN[string] + fret, string, fret };
}
type Mode = (a: { midi: number; fret: number }) => number | null;
const right: Mode = (a) => a.midi;
const wrong: Mode = (a) => (a.fret <= 10 ? a.midi + 2 : a.midi - 2);
const silent: Mode = () => null;
let pluckAt = -1;
let sounding: number | null = null;
let pending: number | null = null; // the note that starts at pluckAt
signalAt = () => quiet;
const along = (t: number) => {
  if (t >= pluckAt) sounding = pending; // the string is struck at pluckAt, not before
  return t >= pluckAt && t < pluckAt + 16 ? quiet : sounding === null ? quiet : tone(hz(sounding));
};

/** Advances the clock in 16 ms frames; on every new beat it plays what `mode` says, `lateMs` after the beat. */
function play(ctx: { currentTime: number }, root: HTMLElement, ms: number, mode: Mode, lateMs = 0) {
  signalAt = along;
  let last = "";
  for (let t = 0; t < ms; t += 16) {
    ctx.currentTime += 0.016;
    nowMs = Math.round(ctx.currentTime * 1000);
    vi.advanceTimersByTime(16);
    const beatKey = `${root.querySelector("[data-string]")?.textContent}|${[...root.querySelectorAll("[data-beats] span")].findIndex((s) => s.classList.contains("on"))}`;
    if (beatKey !== last) {
      last = beatKey;
      const a = asked(root);
      if (a) {
        const m = mode(a);
        pluckAt = nowMs + lateMs;
        pending = m;
      }
    }
    tickFrame();
  }
}
const space = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
const results = (root: HTMLElement, r: string) => root.querySelectorAll(`[data-beats] [data-result="${r}"]`).length;

/** Opens the drill with guitar, lets the input warm up, starts the metronome at 120 BPM. */
async function begin(patch: (s: AppState) => void = () => {}) {
  pluckAt = -1;
  sounding = null;
  pending = null;
  const m = mount((s) => {
    s.settings.drill.bpm = 120;
    s.settings.drill.auto = false;
    patch(s);
  });
  await flush();
  await flush();
  vi.useFakeTimers();
  play(m.ctx, m.root, 400, silent); // warm-up of the freshly opened input
  space();
  return m;
}
const COUNT_IN_MS = 100 + 4 * 500;

describe("drill: judging with the metronome", () => {
  it("right notes turn the beats green", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 3 * 500, right);
    expect(results(root, "right")).toBeGreaterThanOrEqual(2);
    expect(results(root, "wrong") + results(root, "none")).toBe(0);
  });

  it("a wrong note is red, marked on the string and named", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 2 * 500 + 200, wrong);
    expect(results(root, "wrong")).toBeGreaterThanOrEqual(1);
    expect(root.querySelector("[data-played]")!.textContent).toMatch(/^gespielt: /);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong").length).toBeGreaterThanOrEqual(1);
  });

  it("nothing played is grey (none)", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 3 * 500, silent);
    expect(results(root, "none")).toBeGreaterThanOrEqual(2);
  });

  it("a late pluck shows its offset to the right of the beat", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 2 * 500 + 200, right, 120);
    const off = root.querySelector<HTMLElement>('[data-beats] [data-result="right"] .beat-off')!;
    expect(parseFloat(off.style.left)).toBeGreaterThan(55);
  });

  it("after autoCycles clean passes the next note comes; an error resets the streak", async () => {
    const cur = (root: HTMLElement) => root.querySelector("[data-queue] .cur")!.textContent;
    let m = await begin((s) => Object.assign(s.settings.drill, { auto: true, autoCycles: 1 }));
    const first = cur(m.root);
    play(m.ctx, m.root, COUNT_IN_MS + 12 * 500, right);
    expect(cur(m.root)).not.toBe(first);
    cleanup?.();
    vi.useRealTimers();
    m = await begin((s) => Object.assign(s.settings.drill, { auto: true, autoCycles: 1 }));
    const again = cur(m.root);
    play(m.ctx, m.root, COUNT_IN_MS + 12 * 500, wrong);
    expect(cur(m.root)).toBe(again);
  });

  it("next to the beat dots: clean passes in a row and clean passes on this note", async () => {
    const { root, ctx } = await begin((s) => Object.assign(s.settings.drill, { auto: true, autoCycles: 3 }));
    const count = () => root.querySelector("[data-count]")!.textContent!;
    play(ctx, root, COUNT_IN_MS + 11 * 500, right);
    expect(root.querySelector("[data-count] .count-row")!.textContent).toBe("1 / 3");
    expect(count()).toContain("1 fehlerfrei bei diesem Ton");
    play(ctx, root, 10 * 500, wrong);
    expect(root.querySelector("[data-count] .count-row")!.textContent).toBe("0 / 3");
    expect(count()).toContain("1 fehlerfrei bei diesem Ton");
  });

  it("the full streak stays visible until the next note starts", async () => {
    const { root, ctx } = await begin((s) => Object.assign(s.settings.drill, { auto: true, autoCycles: 1 }));
    const row = () => root.querySelector("[data-count] .count-row")!.textContent;
    play(ctx, root, COUNT_IN_MS + 9 * 500 + 300, right); // the last beat of the first pass is judged
    expect(row()).toBe("1 / 1");
    play(ctx, root, 400, right); // the first beat of the next note
    expect(row()).toBe("0 / 1");
  });

  it("without auto-advance the streak has no target", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 11 * 500, right);
    expect(root.querySelector("[data-count] .count-row")!.textContent).toBe("1");
  });

  it("step 5 keeps moving on as before, with or without errors", async () => {
    const { root, ctx } = await begin((s) => (s.settings.drill.step = 5));
    const first = root.querySelector("[data-queue] .cur")!.textContent;
    play(ctx, root, COUNT_IN_MS + 7 * 500, silent);
    expect(root.querySelector("[data-queue] .cur")!.textContent).not.toBe(first);
  });

  it("Space stops and shows the summary; nothing reaches the learning state", async () => {
    const { root, ctx, app } = await begin();
    play(ctx, root, COUNT_IN_MS + 12 * 500, wrong);
    space();
    expect(root.querySelector("[data-status]")!.textContent).toMatch(/Durchgang|Durchgänge/);
    expect(root.querySelector("[data-status]")!.textContent).toContain("Fehler");
    expect(Object.keys(app.state.cards)).toHaveLength(0);
  });

  // Review Focus
  it("changing the tempo mid-run gives no false 'none'", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 2 * 500, right);
    const bpm = root.querySelector<HTMLInputElement>("[data-bpm]")!;
    bpm.value = "100";
    bpm.dispatchEvent(new Event("input", { bubbles: true }));
    play(ctx, root, 4 * 600, right);
    expect(results(root, "none")).toBe(0);
  });

  it("switching to keyboard mid-run ends the judging", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 2 * 500, right);
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="keyboard"]')!.click();
    play(ctx, root, 3 * 500, silent);
    expect(results(root, "right") + results(root, "wrong") + results(root, "none")).toBe(0);
  });

  it("← → resets the streak and shows the summary so far", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 12 * 500, wrong);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(root.querySelector("[data-status]")!.textContent).toMatch(/Durchgang|Durchgänge/);
  });

  it("device unplugged: the metronome goes on, the drill says so, no more judging", async () => {
    const { root, ctx, d } = await begin();
    play(ctx, root, COUNT_IN_MS + 500, right);
    d.input.end();
    expect(root.querySelector("[data-guitar-msg]")!.textContent).toContain("Gerät getrennt");
    const before = results(root, "right") + results(root, "wrong") + results(root, "none");
    play(ctx, root, 3 * 500, silent);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(results(root, "none")).toBe(0);
    expect(before).toBeGreaterThanOrEqual(0);
  });
});

describe("drill step 1: metronome option and 'follows you'", () => {
  /** Note from the stage, string from the highlighted entry of the sequence. */
  function askedStep1(root: HTMLElement) {
    const note = root.querySelector("[data-note]")!.textContent!;
    const k = Number(root.querySelector("[data-seq] .cur")?.textContent);
    if (!k || !NAME_TO_PC.has(note)) return null;
    const string = 6 - k;
    const fret = (NAME_TO_PC.get(note)! - (OPEN[string] % 12) + 12) % 12;
    return { midi: OPEN[string] + fret, string, fret };
  }
  /** One pluck in follow mode: a silent frame, then the note for a few frames. */
  function pluck(midi: number) {
    signalAt = () => quiet;
    nowMs += 16;
    tickFrame();
    signalAt = () => tone(hz(midi));
    for (let i = 0; i < 12; i++) {
      nowMs += 16;
      tickFrame();
    }
  }
  async function step1(patch: (s: AppState) => void = () => {}) {
    const m = mount((s) => {
      s.settings.drill.step = 1;
      patch(s);
    });
    await flush();
    await flush();
    for (let i = 0; i < 22; i++) {
      nowMs += 16;
      tickFrame(); // warm-up
    }
    return m;
  }

  it("the metronome switch is saved; with it Space counts in and runs the metronome", async () => {
    const { root, app, ctx } = await step1((s) => (s.settings.answerInput = "keyboard"));
    const box = root.querySelector<HTMLInputElement>("[data-step1-metro]")!;
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.drill.step1Metronome).toBe(true);
    vi.useFakeTimers();
    space();
    ctx.currentTime += 0.2;
    vi.advanceTimersByTime(200);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(root.querySelector("[data-string]")!.textContent).toMatch(/1/); // the count-in
    expect(root.querySelectorAll("[data-board] circle.mark.same").length).toBeGreaterThan(0); // step 1 help stays
  });

  it("without metronome: a right note moves to the next string, a wrong one stays and is named", async () => {
    const { root } = await step1();
    const first = askedStep1(root)!;
    pluck(first.fret <= 10 ? first.midi + 2 : first.midi - 2);
    expect(askedStep1(root)!.string).toBe(first.string);
    expect(root.querySelector("[data-played]")!.textContent).toMatch(/^gespielt: /);
    pluck(first.midi);
    expect(askedStep1(root)!.string).not.toBe(first.string);
    expect(root.querySelector("[data-played]")!.textContent).toBe("");
  });

  it("after N clean passes the next note comes, with no seconds timer", async () => {
    const { root } = await step1((s) => Object.assign(s.settings.drill, { auto: true, autoCycles: 1 }));
    vi.useFakeTimers();
    space(); // would start the seconds countdown without guitar
    expect(vi.getTimerCount()).toBe(0);
    const note = root.querySelector("[data-note]")!.textContent;
    for (let i = 0; i < 10; i++) pluck(askedStep1(root)!.midi);
    expect(root.querySelector("[data-note]")!.textContent).not.toBe(note);
  });

  it("without guitar step 1 keeps its seconds countdown", async () => {
    const { root } = await step1((s) => {
      s.settings.answerInput = "keyboard";
      s.settings.drill.auto = true;
    });
    vi.useFakeTimers();
    space();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(root.querySelector("[data-status]")!.textContent).toMatch(/\d/);
  });
});

describe("review fixes: drill with guitar", () => {
  const cur = (root: HTMLElement) => root.querySelector("[data-queue] .cur")!.textContent;
  const onIndex = (root: HTMLElement) => [...root.querySelectorAll("[data-beats] > span")].findIndex((s) => s.classList.contains("on"));
  /** Step 2 in the original order, 120 BPM: a player who knows the order and plucks `earlyMs` before every beat. */
  function playEarly(m: { ctx: { currentTime: number }; root: HTMLElement }, startCt: number, pc: number, untilBeat: number, earlyMs: number) {
    signalAt = along;
    const beatMs = (i: number) => Math.round((startCt + 0.1 + i * 0.5) * 1000);
    const midiOf = (i: number) => {
      const pos = (i - 4) % 10;
      const s = pos <= 5 ? pos : 10 - pos;
      return OPEN[s] + ((pc - (OPEN[s] % 12) + 12) % 12);
    };
    let next = 4;
    while (nowMs < beatMs(untilBeat) + 50) {
      m.ctx.currentTime += 0.016;
      nowMs = Math.round(m.ctx.currentTime * 1000);
      vi.advanceTimersByTime(16);
      if (next <= untilBeat && nowMs >= beatMs(next) - earlyMs) {
        pluckAt = nowMs;
        pending = midiOf(next);
        next++;
      }
      tickFrame();
    }
  }
  async function mountEarly(auto: boolean) {
    pluckAt = -1;
    pending = null;
    sounding = null;
    const m = mount((s) => Object.assign(s.settings.drill, { bpm: 120, auto, autoCycles: 1, stringOrder: "original" }));
    const first = m.root.querySelector("[data-note]")!.textContent!;
    await flush();
    await flush();
    vi.useFakeTimers();
    play(m.ctx, m.root, 400, silent);
    const startCt = m.ctx.currentTime;
    space();
    return { m, first, startCt };
  }

  it("an early pluck on the last beat of a pass does not jump a beat too soon (auto after 1 clean pass)", async () => {
    const { m, first, startCt } = await mountEarly(true);
    playEarly(m, startCt, NAME_TO_PC.get(first)!, 13, 100);
    expect(onIndex(m.root)).toBe(9); // the last beat of the pass still sounds as such
    expect(m.root.querySelector("[data-note]")!.textContent).toBe(first);
  });

  it("early results on the first beat of a pass are kept", async () => {
    const { m, first, startCt } = await mountEarly(false);
    playEarly(m, startCt, NAME_TO_PC.get(first)!, 13, 100);
    expect(m.root.querySelectorAll("[data-beats] > span")[0].getAttribute("data-result")).toBe("right");
  });

  it("guitar selected but the microphone failed: auto-advance still works", async () => {
    const d = deps();
    d.openInput = vi.fn(async () => Promise.reject(new Error("no device")));
    const m = mount((s) => Object.assign(s.settings.drill, { bpm: 120, auto: true, autoCycles: 1 }), d);
    await flush();
    await flush();
    vi.useFakeTimers();
    const first = cur(m.root);
    space();
    play(m.ctx, m.root, COUNT_IN_MS + 12 * 500, silent);
    expect(cur(m.root)).not.toBe(first);
  });

  it("changing the step keeps the summary of the round", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 12 * 500, wrong);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }));
    expect(root.querySelector("[data-status]")!.textContent).toMatch(/Durchgang|Durchgänge/);
  });

  it("a pass that spans a tempo change is not clean", async () => {
    const { root, ctx } = await begin((s) => (s.settings.drill.autoCycles = 3));
    play(ctx, root, COUNT_IN_MS + 2 * 500, right);
    const bpm = root.querySelector<HTMLInputElement>("[data-bpm]")!;
    bpm.value = "100";
    bpm.dispatchEvent(new Event("input", { bubbles: true }));
    play(ctx, root, 10 * 600, right);
    expect(root.querySelector("[data-count] .count-row")!.textContent).toBe("0");
  });

  it("Esc stops the drill and shows the summary", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 3 * 500, wrong);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(root.querySelector("[data-status]")!.textContent).toContain("Fehler");
  });

  it("step 1 with metronome keeps its help on the neck when a wrong note is marked", async () => {
    const { root, ctx } = await begin((s) => Object.assign(s.settings.drill, { step: 1, step1Metronome: true }));
    play(ctx, root, COUNT_IN_MS + 2 * 500 + 200, wrong);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong").length).toBeGreaterThanOrEqual(1);
    expect(root.querySelectorAll("[data-board] circle.mark.same").length).toBeGreaterThan(0);
  });
});

describe("review fixes: step 1 follows you", () => {
  function askedStep1(root: HTMLElement) {
    const note = root.querySelector("[data-note]")!.textContent!;
    const k = Number(root.querySelector("[data-seq] .cur")?.textContent);
    if (!k || !NAME_TO_PC.has(note)) return null;
    const string = 6 - k;
    const fret = (NAME_TO_PC.get(note)! - (OPEN[string] % 12) + 12) % 12;
    return { midi: OPEN[string] + fret, string, fret };
  }
  function pluck(midi: number) {
    signalAt = () => quiet;
    nowMs += 16;
    tickFrame();
    signalAt = () => tone(hz(midi));
    for (let i = 0; i < 12; i++) {
      nowMs += 16;
      tickFrame();
    }
  }
  async function step1(patch: (s: AppState) => void = () => {}) {
    const m = mount((s) => {
      s.settings.drill.step = 1;
      patch(s);
    });
    await flush();
    await flush();
    for (let i = 0; i < 22; i++) {
      nowMs += 16;
      tickFrame();
    }
    return m;
  }

  it("changing the note by hand shows the summary and starts the streak again", async () => {
    const { root } = await step1();
    const a = askedStep1(root)!;
    pluck(a.fret <= 10 ? a.midi + 2 : a.midi - 2);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(root.querySelector("[data-status]")!.textContent).toContain("Fehler");
    expect(root.querySelector("[data-count] .count-row")!.textContent).toBe("0");
  });

  it("after the last clean pass the full streak stays until the new note is played", async () => {
    const { root } = await step1((s) => Object.assign(s.settings.drill, { stringOrder: "original", auto: true, autoCycles: 1 }));
    const row = () => root.querySelector("[data-count] .count-row")!.textContent;
    const first = root.querySelector("[data-note]")!.textContent;
    for (let i = 0; i < 10; i++) pluck(askedStep1(root)!.midi);
    expect(root.querySelector("[data-note]")!.textContent).not.toBe(first);
    expect(row()).toBe("1 / 1");
    pluck(askedStep1(root)!.midi);
    expect(row()).toBe("0 / 1");
  });

  it("follow mode hints ← →, not Space", async () => {
    const { root } = await step1((s) => (s.settings.drill.auto = true));
    const status = root.querySelector("[data-status]")!.textContent!;
    expect(status).toContain("Ton wechseln");
    expect(status).not.toContain("Space");
  });

  it("the note-name switch keeps the follow-mode position", async () => {
    const { root } = await step1((s) => (s.settings.drill.stringOrder = "original"));
    for (let i = 0; i < 3; i++) pluck(askedStep1(root)!.midi);
    const box = root.querySelector<HTMLInputElement>("[data-labels]")!;
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    const spans = [...root.querySelectorAll("[data-seq] span")];
    expect(spans.findIndex((s) => s.classList.contains("cur"))).toBe(3);
  });

  it("a clean pass shows up next to the dots", async () => {
    const { root } = await step1((s) => (s.settings.drill.stringOrder = "original"));
    for (let i = 0; i < 10; i++) pluck(askedStep1(root)!.midi);
    expect(root.querySelector("[data-count]")!.textContent).toContain("1 fehlerfrei bei diesem Ton");
  });

  it("the highlight follows the position in the pass, also on the way back", async () => {
    const { root } = await step1((s) => (s.settings.drill.stringOrder = "original"));
    for (let i = 0; i < 7; i++) pluck(askedStep1(root)!.midi);
    const spans = [...root.querySelectorAll("[data-seq] span")];
    expect(spans.findIndex((s) => s.classList.contains("cur"))).toBe(7);
  });

  it("a seconds countdown started with keyboard stops once guitar follows", async () => {
    const m = mount((s) => {
      s.settings.answerInput = "keyboard";
      s.settings.drill.step = 1;
      s.settings.drill.auto = true;
    });
    vi.useFakeTimers();
    space();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    m.root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("with guitar the step-1 auto field sets the clean passes, not seconds", async () => {
    const { root, app } = await step1((s) => (s.settings.drill.auto = true));
    expect(root.querySelector("[data-autounit]")!.textContent).toBe("Durchgänge");
    const v = root.querySelector<HTMLInputElement>("[data-autoval]")!;
    expect(v.value).toBe("3");
    v.value = "2";
    v.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.drill.autoCycles).toBe(2);
  });
});

describe("cleanup round: drill", () => {
  const status = (root: HTMLElement) => root.querySelector("[data-status]")!.textContent!;
  /** Guitar drill whose microphone is still opening; open() or fail() decides. */
  function mountOpening() {
    pluckAt = -1;
    sounding = null;
    pending = null;
    vi.useFakeTimers();
    const d = deps();
    let settle: { ok: () => void; fail: () => void } = { ok: () => {}, fail: () => {} };
    d.openInput = vi.fn(
      () =>
        new Promise<typeof d.input>((res, rej) => {
          settle = { ok: () => res(d.input), fail: () => rej(new Error("no device")) };
        }),
    );
    const m = mount((s) => Object.assign(s.settings.drill, { bpm: 120, auto: false }), d);
    const micro = async () => {
      for (let i = 0; i < 30; i++) await Promise.resolve();
    };
    return { ...m, open: async () => (settle.ok(), micro()), fail: async () => (settle.fail(), micro()) };
  }

  it("right and wrong dots differ by shape, not only colour", async () => {
    let m = await begin();
    play(m.ctx, m.root, COUNT_IN_MS + 2 * 500 + 200, right);
    const ok = m.root.querySelector('[data-beats] [data-result="right"] svg')?.outerHTML;
    expect(m.root.querySelector("[data-beats]")!.getAttribute("aria-hidden")).toBe("true");
    cleanup?.();
    vi.useRealTimers();
    m = await begin();
    play(m.ctx, m.root, COUNT_IN_MS + 2 * 500 + 200, wrong);
    const bad = m.root.querySelector('[data-beats] [data-result="wrong"] svg')?.outerHTML;
    expect(ok).toBeTruthy();
    expect(bad).toBeTruthy();
    expect(ok).not.toBe(bad);
  });

  it("Space while the microphone opens starts a judged round once it is open", async () => {
    const m = mountOpening();
    space();
    expect(status(m.root)).toContain("Warte auf das Mikrofon");
    await m.open();
    play(m.ctx, m.root, COUNT_IN_MS + 2 * 500 + 200, right);
    expect(results(m.root, "right")).toBeGreaterThanOrEqual(1);
  });

  it("two Spaces while opening start one judged round", async () => {
    const m = mountOpening();
    space();
    space();
    await m.open();
    play(m.ctx, m.root, COUNT_IN_MS + 2 * 500 + 200, right);
    expect(status(m.root)).toContain("Space stoppt");
    expect(results(m.root, "right")).toBeGreaterThanOrEqual(1);
  });

  it("switching to keyboard while waiting for the microphone frees Space", async () => {
    const m = mountOpening();
    space();
    m.root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="keyboard"]')!.click();
    await m.open(); // the late answer is not wanted any more
    expect(status(m.root)).not.toContain("Warte auf das Mikrofon");
    space();
    expect(status(m.root)).toContain("Space stoppt");
  });

  it("a refused microphone after switching to keyboard does not start the metronome", async () => {
    const m = mountOpening();
    space();
    m.root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="keyboard"]')!.click();
    await m.fail();
    play(m.ctx, m.root, COUNT_IN_MS + 500, silent);
    expect(status(m.root)).not.toContain("Space stoppt");
    expect(m.root.querySelector("[data-string]")!.textContent).not.toMatch(/Saite d/);
  });

  it("the microphone fails while waiting: the round starts unjudged and says so", async () => {
    const m = mountOpening();
    space();
    await m.fail();
    play(m.ctx, m.root, COUNT_IN_MS + 2 * 500 + 200, right);
    expect(m.root.querySelector("[data-string]")!.textContent).toMatch(/Saite \d/);
    expect(m.root.textContent).toContain("nicht bewertet");
    expect(m.root.querySelectorAll("[data-beats] [data-result]")).toHaveLength(0);
  });

  it("a late result of the old note does not spoil the new note's first pass", async () => {
    const { root, ctx } = await begin();
    const note = () => root.querySelector("[data-note]")!.textContent;
    // beat 2 of the old note is left out: its "nothing played" is decided only after the note changed
    play(ctx, root, COUNT_IN_MS + 2 * 500 + 60, silent);
    const old = note();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    play(ctx, root, 10 * 500 + 400, (a) => (note() === old ? null : a.midi)); // only the new note is played
    expect(root.querySelector("[data-count] .count-row")!.textContent).toBe("1");
  });

  it("switching to keyboard mid-run clears the counter", async () => {
    const { root, ctx } = await begin();
    play(ctx, root, COUNT_IN_MS + 9 * 500 + 300, right);
    expect(root.querySelector("[data-count]")!.textContent).not.toBe("");
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="keyboard"]')!.click();
    expect(root.querySelector("[data-count]")!.textContent).toBe("");
  });

  it("the note-name switch redraws the stopped step-1 metronome board", () => {
    const { root } = mount((s) => Object.assign(s.settings.drill, { step: 1, step1Metronome: true }));
    const texts = () => root.querySelectorAll("[data-board] text").length;
    const before = texts();
    const box = root.querySelector<HTMLInputElement>("[data-labels]")!;
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    expect(texts()).toBeGreaterThan(before);
  });
});
