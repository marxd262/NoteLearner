// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AudioInput, InputError } from "../audio/input";
import { tone } from "../audio/test-signals";
import { unlockOrder } from "../core/cards";
import { GUITAR_6_STD } from "../core/instrument";
import { effectiveMs } from "../core/stats";
import { type AppState, defaultState } from "../core/store";
import type { GuitarDeps } from "./guitar-test";
import { sessionPage } from "./session";

const flush = () => new Promise((r) => setTimeout(r, 0));
const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const quiet = new Float32Array(2048);
const order = unlockOrder(GUITAR_6_STD);
const idx = (s: number, f: number) => order.findIndex((p) => p.string === s && p.fret === f);

let frames: ((t: number) => void)[] = [];
let signal: Float32Array = quiet;
/** One rAF frame on a clock that never falls behind performance.now(), like the browser. */
let clock = 0;
const tick = () => {
  clock = Math.max(clock + 16, performance.now());
  frames.shift()?.(clock);
};
/** A freshly opened input warms up for 300 ms: let that pass in silence. */
const warm = () => {
  signal = quiet;
  for (let i = 0; i < 22; i++) tick();
};
/** A pluck: silence, then the tone for a few frames. */
const pluck = (midi: number) => {
  signal = quiet;
  tick();
  signal = tone(hz(midi));
  for (let i = 0; i < 12; i++) tick(); // past the 150 ms window, so a wrong note is decided too
};

function fakeInput() {
  let ended: (() => void) | undefined;
  const inp: AudioInput & { end(): void } = {
    sampleRate: 48000, bufferSize: 2048, channels: 1, requestedChannels: 32, deviceId: "helix", deviceLabel: "Line 6 Helix",
    filters: {}, baseLatency: null, outputLatency: null,
    read: (_c, out) => out.set(signal),
    onEnded: (cb) => (ended = cb),
    close: vi.fn(),
    end: () => ended?.(),
  };
  return inp;
}

function deps(over: Partial<GuitarDeps> & { input?: ReturnType<typeof fakeInput> } = {}) {
  frames = [];
  signal = quiet;
  clock = performance.now(); // each test starts its own clock
  const input = over.input ?? fakeInput();
  return {
    input,
    openInput: vi.fn(async () => input),
    listInputs: vi.fn(async () => []),
    raf: vi.fn((cb: (t: number) => void) => frames.push(cb)),
    caf: vi.fn(),
    ...over,
  };
}

let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

/** Card A on the low E string only (index of string 0 / fret 5), guitar on. */
function mount(d: ReturnType<typeof deps>, patch: (s: AppState) => void = () => {}, mode: "learn" | "weak" = "learn") {
  const state = defaultState();
  state.settings.answerInput = "guitar";
  state.settings.cardTypes = ["name2pos"];
  state.settings.autoNextBy.guitar.on = false;
  state.unlocked[GUITAR_6_STD.id].name2pos = [idx(0, 5)];
  patch(state);
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage(mode, d)(root, app);
  return { root, app };
}
const start = async () => {
  key(" ");
  await flush();
  await flush();
  warm();
};
const attempts = (app: { state: AppState }) => Object.values(app.state.cards).flatMap((c) => c.attempts);

describe("input switch", () => {
  it("guitar greys out pos2name, falls back to name2pos and keeps the keyboard choice", () => {
    const d = deps();
    const { root, app } = mount(d, (s) => {
      s.settings.answerInput = "keyboard";
      s.settings.cardTypes = ["pos2name"];
    });
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    expect(app.state.settings.answerInput).toBe("guitar");
    expect(root.querySelector<HTMLInputElement>('[data-types] input[value="pos2name"]')!.disabled).toBe(true);
    expect(root.querySelector(".multi-btn")!.textContent).toContain("Name → Bild");
    expect(app.state.settings.cardTypes).toEqual(["pos2name"]); // the keyboard selection stays
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="keyboard"]')!.click();
    expect(root.querySelector(".multi-btn")!.textContent).toContain("Bild → Name");
  });

  it("the microphone opens with guitar (before Space) and closes on switching back and on leaving", async () => {
    const d = deps();
    const { root } = mount(d);
    await start();
    expect(d.openInput).toHaveBeenCalledTimes(1);
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="keyboard"]')!.click();
    expect(d.input.close).toHaveBeenCalledTimes(1);
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    await flush();
    await flush();
    cleanup?.();
    cleanup = undefined;
    expect(d.caf).toHaveBeenCalled();
  });

  it("the status line shows device and the heard note", async () => {
    const d = deps();
    const { root } = mount(d);
    await start();
    pluck(57);
    expect(root.querySelector("[data-meter]")!.textContent).toContain("Line 6 Helix");
    expect(root.querySelector("[data-tuner-note]")!.textContent).toBe("A₃");
    expect(root.querySelector("[data-signal]")!.hasAttribute("data-on")).toBe(true);
  });
});

describe("answering by guitar", () => {
  it("name2pos: a pluck on the right note is right; attempt is a guitar one with a small time; eval says what was heard", async () => {
    const d = deps();
    const { root, app } = mount(d);
    await start();
    pluck(45); // A2 = low E string, fret 5
    const [a] = attempts(app);
    expect(a).toMatchObject({ correct: true, input: "guitar" });
    expect(a.ms).toBeGreaterThanOrEqual(0);
    expect(a.ms).toBeLessThan(1000);
    expect(root.querySelector("[data-stats]")!.innerHTML).toContain("A₂");
  });

  it("both octaves of a name2pos card count (fret 0 and 12)", async () => {
    const d = deps();
    const { app } = mount(d, (s) => (s.unlocked[GUITAR_6_STD.id].name2pos = [idx(0, 0)]));
    await start();
    pluck(52); // E3 = low E string fret 12
    expect(attempts(app)[0].correct).toBe(true);
  });

  it("a wrong note is wrong and marked on the asked string when it lies there", async () => {
    const d = deps();
    const { root, app } = mount(d);
    await start();
    pluck(47); // B2 = low E string fret 7
    expect(attempts(app)[0].correct).toBe(false);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong")).toHaveLength(1);
  });

  it("board clicks are ignored while asking with guitar", async () => {
    const d = deps();
    const { root, app } = mount(d);
    await start();
    root.querySelectorAll("[data-board] rect.hit")[0 * 13 + 5].dispatchEvent(new Event("mousedown")); // the right spot
    expect(attempts(app)).toHaveLength(0);
  });

  it("a note ringing from the last answer does not answer the next question", async () => {
    const d = deps();
    const { app } = mount(d);
    await start();
    pluck(45);
    key(" "); // next question while A2 still rings
    for (let i = 0; i < 6; i++) tick();
    expect(attempts(app)).toHaveLength(1);
  });

  it("zone by guitar: any order, octave outside ignored, other name is a miss and the question goes on", async () => {
    const d = deps();
    const { app } = mount(d, (s) => {
      s.settings.cardTypes = ["zone"];
      s.unlocked[GUITAR_6_STD.id].name2pos = [idx(0, 5), idx(5, 5)]; // only zone A, frets 3–6 is free
    });
    await start();
    pluck(69); // A4 high e fret 5: found
    pluck(57); // A3 elsewhere: ignored
    pluck(60); // C4: a miss, goes on
    expect(attempts(app)).toHaveLength(0);
    pluck(45); // A2 low E fret 5: last spot
    const [a] = attempts(app);
    expect(a).toMatchObject({ correct: false, input: "guitar" });
  });

  it("auto-next uses the guitar times with guitar on", async () => {
    const d = deps();
    const { root } = mount(d, (s) => (s.settings.autoNextBy.guitar = { on: true, okMs: 1500, badMs: 4000 }));
    await start();
    pluck(45);
    expect(root.querySelector<HTMLElement>("[data-autobar]")!.style.animationDuration).toBe("1500ms");
  });

  it("changing the guitar target updates the scale at once", () => {
    const d = deps();
    const { root, app } = mount(d);
    const el = root.querySelector<HTMLInputElement>("[data-target-guitar]")!;
    el.value = "4";
    el.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.targetMs.guitar).toBe(4000);
    expect(effectiveMs({ ts: 0, ms: 4000, correct: true, input: "guitar" })).toBe(3000);
  });

  it("Weak Spots with guitar never asks pos2name", async () => {
    const d = deps();
    const { root } = mount(d, (s) => {
      s.settings.cardTypes = ["pos2name", "name2pos"];
      s.cards[`${GUITAR_6_STD.id}:pos2name:0:0`] = { attempts: [{ ts: 1, ms: 9000, correct: false }], total: 1, wrong: 1, firstSeen: 1 };
    }, "weak");
    await start();
    expect(root.querySelector("[data-names]")!.hasAttribute("hidden")).toBe(true); // name buttons belong to pos2name only
    expect(root.querySelector("[data-stage] .sub")!.textContent).toContain("Saite");
  });
});

describe("guitar edge cases", () => {
  it("switching to guitar mid-question discards the question without an attempt", async () => {
    const d = deps();
    const { root, app } = mount(d, (s) => {
      s.settings.answerInput = "keyboard";
    });
    key(" ");
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    await flush();
    await flush();
    warm();
    expect(attempts(app)).toHaveLength(0);
    pluck(45);
    expect(attempts(app)[0]).toMatchObject({ input: "guitar" });
  });

  it("leaving while the microphone opens closes the late stream; no frame loop left", async () => {
    let resolve!: (i: AudioInput) => void;
    const inp = fakeInput();
    const d = deps({ openInput: vi.fn(() => new Promise<AudioInput>((r) => (resolve = r))) });
    mount(d);
    key(" ");
    cleanup?.();
    cleanup = undefined;
    resolve(inp);
    await flush();
    expect(inp.close).toHaveBeenCalledTimes(1);
    expect(d.raf).not.toHaveBeenCalled();
  });

  it("notes played during a pause are no answer; resume re-arms", async () => {
    const d = deps();
    const { app } = mount(d);
    await start();
    await new Promise((r) => setTimeout(r, 450)); // past the Space bounce guard
    key(" "); // pause
    pluck(45);
    expect(attempts(app)).toHaveLength(0);
    key(" "); // resume
    pluck(45);
    expect(attempts(app)).toHaveLength(1);
  });

  it("an open error shows the reason in place of the question with a link to the guitar tab", async () => {
    const d = deps({ openInput: vi.fn(async () => Promise.reject(new InputError("denied", "no"))) });
    const { root } = mount(d);
    await start();
    expect(root.querySelector("[data-stage]")!.textContent).toContain("verweigert");
    expect(root.querySelector('[data-stage] a[href="#/fortschritt/gitarre"]')).not.toBeNull();
  });

  it("device unplugged during a question: the session pauses and shows the disconnect text", async () => {
    const d = deps();
    const { root } = mount(d);
    await start();
    d.input.end();
    expect(root.querySelector("[data-stage]")!.textContent).toContain("Gerät getrennt");
    expect(d.input.close).toHaveBeenCalled();
  });
});

describe("correcting a misheard answer", () => {
  const hit = (root: HTMLElement, s: number, f: number) =>
    root.querySelectorAll("[data-board] rect.hit")[s * 13 + f].dispatchEvent(new Event("mousedown"));

  it("name2pos: a click on the asked string re-judges, keeps the time and sets corrected", async () => {
    const d = deps();
    const { root, app } = mount(d);
    await start();
    pluck(47); // heard B2: wrong
    const before = attempts(app)[0];
    expect(root.querySelector<HTMLElement>("[data-correct-hint]")!.hidden).toBe(false);
    hit(root, 0, 5); // "I played fret 5"
    const [a] = attempts(app);
    expect(a).toMatchObject({ correct: true, corrected: true, input: "guitar", ms: before.ms });
    expect(Object.values(app.state.cards)[0].wrong).toBe(0);
    expect(app.save).toHaveBeenCalled();
  });

  it("clicks on other strings are ignored; several corrections: the last click counts", async () => {
    const d = deps();
    const { root, app } = mount(d);
    await start();
    pluck(45); // right
    hit(root, 1, 0);
    expect(attempts(app)[0]).not.toHaveProperty("corrected");
    hit(root, 0, 7);
    hit(root, 0, 5);
    hit(root, 0, 7);
    expect(attempts(app)).toHaveLength(1);
    expect(attempts(app)[0]).toMatchObject({ correct: false, corrected: true });
  });

  it("zone: clicking a red spot removes that miss; no miss left → right and corrected", async () => {
    const d = deps();
    const { root, app } = mount(d, (s) => {
      s.settings.cardTypes = ["zone"];
      s.unlocked[GUITAR_6_STD.id].name2pos = [idx(0, 5), idx(5, 5)];
    });
    await start();
    pluck(60); // C4 on the G string, fret 5: a red spot in the zone
    pluck(69);
    pluck(45);
    expect(attempts(app)[0].correct).toBe(false);
    hit(root, 3, 5);
    expect(attempts(app)[0]).toMatchObject({ correct: true, corrected: true });
  });

  it("a correction stops auto-next for good; Space still goes on", async () => {
    const d = deps();
    const { root } = mount(d, (s) => (s.settings.autoNextBy.guitar.on = true));
    await start();
    pluck(47);
    expect(root.querySelector("[data-autobar]")!.hasAttribute("data-running")).toBe(true);
    hit(root, 0, 5);
    expect(root.querySelector("[data-autobar]")!.hasAttribute("data-running")).toBe(false);
    key(" ");
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(true);
  });

  it("a correction never locks again", async () => {
    const d = deps();
    const { root, app } = mount(d);
    await start();
    pluck(45);
    const before = [...app.state.unlocked[GUITAR_6_STD.id].name2pos];
    hit(root, 0, 7);
    expect(app.state.unlocked[GUITAR_6_STD.id].name2pos).toEqual(expect.arrayContaining(before));
  });

  it("no correction hint and no effect for keyboard attempts", () => {
    const d = deps();
    const { root, app } = mount(d, (s) => (s.settings.answerInput = "keyboard"));
    key(" ");
    hit(root, 0, 7); // wrong by click
    expect(root.querySelector<HTMLElement>("[data-correct-hint]")!.hidden).toBe(true);
    hit(root, 0, 5);
    expect(attempts(app)[0]).toEqual(expect.objectContaining({ correct: false }));
    expect(attempts(app)[0]).not.toHaveProperty("corrected");
  });
});

describe("Selector.revise", () => {
  it("wrong→right removes the forced repeat; right→wrong adds it", async () => {
    const { Selector } = await import("../core/select");
    const { buildCards } = await import("../core/cards");
    const cards = buildCards(GUITAR_6_STD).filter((c) => c.dir === "name2pos").slice(0, 6);
    const sel = new Selector(() => 0);
    sel.report(cards[0], false, 0); // forced, due at once
    sel.revise(cards[0], true, 0);
    const weight = () => 1;
    const byId = (id: string) => cards.find((c) => c.id === id);
    expect(sel.next(cards.slice(1), weight, byId).id).not.toBe(cards[0].id);
    sel.revise(cards[1], false, 0);
    expect(sel.next(cards.slice(2), weight, byId).id).toBe(cards[1].id);
  });
});

describe("review fixes", () => {
  const hit = (root: HTMLElement, s: number, f: number) =>
    root.querySelectorAll("[data-board] rect.hit")[s * 13 + f].dispatchEvent(new Event("mousedown"));

  it("lowering the name→position target judges guitar answers with the new factor (no wrong lock)", () => {
    const d = deps();
    const id = `${GUITAR_6_STD.id}:name2pos:0:9`;
    const { root, app } = mount(d, (s) => {
      s.settings.answerInput = "keyboard";
      s.unlocked[GUITAR_6_STD.id].name2pos = [...defaultState().unlocked[GUITAR_6_STD.id].name2pos, idx(0, 5)].sort((a, b) => a - b);
      s.cards[id] = { attempts: [1, 2, 3].map((ts) => ({ ts, ms: 4000, correct: true, input: "guitar" as const })), total: 3, wrong: 0, firstSeen: 1 };
    });
    const el = root.querySelector<HTMLInputElement>("[data-target='name2pos']")!;
    el.value = "2";
    el.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.unlocked[GUITAR_6_STD.id].name2pos).toContain(idx(0, 5));
  });

  it("lowering the guitar target locks name→position positions that no longer sit; raising it gives them back", () => {
    const d = deps();
    const id = `${GUITAR_6_STD.id}:name2pos:0:9`;
    const start = defaultState().unlocked[GUITAR_6_STD.id].name2pos;
    const { root, app } = mount(d, (s) => {
      s.unlocked[GUITAR_6_STD.id].name2pos = [...start, idx(0, 5)].sort((a, b) => a - b);
      // played in 4 s: sits at a guitar target of 5 s, not at 3 s
      s.cards[id] = { attempts: [1, 2, 3].map((ts) => ({ ts, ms: 4000, correct: true, input: "guitar" as const })), total: 3, wrong: 0, firstSeen: 1 };
    });
    const el = root.querySelector<HTMLInputElement>("[data-target-guitar]")!;
    el.value = "3";
    el.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.unlocked[GUITAR_6_STD.id].name2pos).toEqual(start);
    el.value = "5";
    el.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.unlocked[GUITAR_6_STD.id].name2pos).toContain(idx(0, 5));
  });

  it("ticking a type in guitar mode does not add the name→position fallback to the choice", () => {
    const { root, app } = mount(deps(), (s) => (s.settings.cardTypes = ["pos2name"]));
    const zone = root.querySelector<HTMLInputElement>('.multi-pop input[value="zone"]')!;
    zone.checked = true;
    zone.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.cardTypes).toEqual(["pos2name", "zone"]);
  });

  it("the tuner is written only when what it shows changes", async () => {
    const d = deps();
    const { root } = mount(d);
    await flush();
    await flush();
    warm();
    const tuner = root.querySelector("[data-tuner]")!;
    let changes = 0;
    const obs = new MutationObserver((m) => (changes += m.length));
    obs.observe(tuner, { subtree: true, childList: true, characterData: true, attributes: true });
    for (let i = 0; i < 20; i++) tick();
    await Promise.resolve();
    obs.disconnect();
    expect(changes).toBe(0);
  });

  it("with guitar text→name is greyed and falls back like position→name", async () => {
    const { root, app } = mount(deps(), (s) => (s.settings.cardTypes = ["text2name"]));
    const box = root.querySelector<HTMLInputElement>('.multi-pop input[value="text2name"]')!;
    expect(box.disabled).toBe(true);
    expect(box.parentElement!.querySelector<HTMLElement>("[data-only-kb]")?.hidden).toBe(false);
    await start();
    expect(root.querySelector("[data-prompt]")).toBeNull();
    expect(root.querySelector("[data-stage] .sub")!.textContent).toMatch(/Saite \d/); // a name → position card
    expect(app.state.settings.cardTypes).toEqual(["text2name"]);
  });

  it("switching to guitar while paused drops a pos2name card", async () => {
    const d = deps();
    const { root } = mount(d, (s) => {
      s.settings.answerInput = "keyboard";
      s.settings.cardTypes = ["pos2name"];
    });
    key(" ");
    await new Promise((r) => setTimeout(r, 450));
    key(" "); // pause
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    key(" "); // resume
    await flush();
    await flush();
    expect(root.querySelector("[data-names]")!.hasAttribute("hidden")).toBe(true);
    expect(root.querySelector("[data-stage] .sub")!.textContent).toContain("Saite");
  });

  it("a played answer that was not recorded (over 60 s) cannot rewrite the previous attempt", async () => {
    const d = deps();
    const id = `${GUITAR_6_STD.id}:name2pos:0:9`;
    const { root, app } = mount(d, (s) => {
      s.cards[id] = { attempts: [{ ts: 1, ms: 900, correct: false }], total: 1, wrong: 1, firstSeen: 1 };
    });
    await start();
    clock += 61_000;
    pluck(45);
    hit(root, 0, 5);
    expect(app.state.cards[id].attempts).toEqual([{ ts: 1, ms: 900, correct: false }]);
    expect(root.querySelector("[data-stats]")!.textContent).not.toContain("korrigiert");
  });

  it("moving over the board during the evaluation holds the timer, so a correction can be made", async () => {
    const d = deps();
    const { root } = mount(d, (s) => (s.settings.autoNextBy.guitar.on = true));
    await start();
    pluck(45);
    // reaching for the mouse to correct: it enters the board and travels on to the place
    const board = root.querySelector("[data-board]")!;
    board.dispatchEvent(new MouseEvent("mousemove", { clientX: 10, clientY: 40 }));
    expect(root.querySelector("[data-autobar]")!.hasAttribute("data-paused")).toBe(false);
    board.dispatchEvent(new MouseEvent("mousemove", { clientX: 60, clientY: 50 }));
    expect(root.querySelector("[data-autobar]")!.hasAttribute("data-paused")).toBe(true);
  });

  it("after a correction the result line keeps what was heard where, and says corrected", async () => {
    const d = deps();
    const { root } = mount(d);
    await start();
    pluck(47); // B2, low E fret 7
    hit(root, 0, 5);
    const line = root.querySelector("[data-stats]")!.textContent!;
    expect(line).toContain("gehört B₂ (Saite 6, Bund 7)");
    expect(line).toContain("korrigiert");
  });
});

describe("gate and the window in Karten", () => {
  it("a brushed neighbour string before the right note still counts as right", async () => {
    const d = deps();
    const { app } = mount(d); // card: A on the low E string (A2 = 45)
    await start();
    signal = quiet;
    tick();
    signal = tone(hz(47)); // the pick touches a neighbour first: B2 settles
    for (let i = 0; i < 4; i++) tick();
    signal = tone(hz(45)); // then the right note, within 150 ms of the pluck
    for (let i = 0; i < 6; i++) tick();
    expect(attempts(app)).toHaveLength(1);
    expect(attempts(app)[0].correct).toBe(true);
  });

  it("user case 1: the A of the last answer, ringing on and jumping to its octave, does not answer the next card", async () => {
    const d = deps();
    const { app } = mount(d, (s) => (s.unlocked[GUITAR_6_STD.id].name2pos = [idx(0, 5), idx(1, 5)])); // A on E, D on A
    await start();
    pluck(attempts(app).length === 0 ? 45 : 45);
    const n = attempts(app).length;
    key(" "); // next question while A2 rings
    signal = tone(hz(57)); // the decay is read as A3: same level, no pluck
    for (let i = 0; i < 20; i++) tick();
    expect(attempts(app)).toHaveLength(n);
  });

  it("with the gate above the playing level nothing is judged and the dot stays grey", async () => {
    const d = deps();
    const { root, app } = mount(d, (s) => (s.settings.input.gateDb = -10));
    await start();
    signal = quiet;
    tick();
    signal = tone(hz(45)).map((v) => v * 0.1); // about −23 dB, under −10
    for (let i = 0; i < 14; i++) tick();
    expect(attempts(app)).toHaveLength(0);
    expect(root.querySelector("[data-signal]")!.hasAttribute("data-on")).toBe(false);
  });
});

describe("the input opens with guitar, before the first question", () => {
  it("opening Karten with guitar opens the microphone at once: level and tuner work, no question yet", async () => {
    const d = deps();
    const { root, app } = mount(d);
    await flush();
    await flush();
    expect(d.openInput).toHaveBeenCalledTimes(1);
    signal = tone(110);
    for (let i = 0; i < 6; i++) tick();
    expect(root.querySelector("[data-tuner-note]")!.textContent).toBe("A₂");
    expect(attempts(app)).toHaveLength(0);
    expect(root.querySelector("[data-stage]")!.textContent).toContain("zum Starten");
  });

  it("switching to guitar while idle opens the microphone right away", async () => {
    const d = deps();
    const { root } = mount(d, (s) => (s.settings.answerInput = "keyboard"));
    expect(d.openInput).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    await flush();
    await flush();
    expect(d.openInput).toHaveBeenCalledTimes(1);
    expect(d.raf).toHaveBeenCalled();
  });

  it("Space while the microphone is still opening starts the first question once it is ready, with one stream", async () => {
    let resolve!: (i: AudioInput) => void;
    const inp = fakeInput();
    const d = deps({ openInput: vi.fn(() => new Promise<AudioInput>((r) => (resolve = r))) });
    const { root } = mount(d);
    key(" ");
    resolve(inp);
    await flush();
    await flush();
    expect(d.openInput).toHaveBeenCalledTimes(1);
    expect(root.querySelector("[data-stage]")!.textContent).toContain("Saite");
  });
});

describe("Alle Stellen on the guitar, string by string", () => {
  // only the card E (pc 4) is free: all its places on frets 0–12 are unlocked in name→position
  const ePlaces: [number, number][] = [[0, 0], [0, 12], [1, 7], [2, 2], [3, 9], [4, 5], [5, 0], [5, 12]];
  const onlyE = (s: AppState) => {
    s.settings.cardTypes = ["allnote"];
    s.unlocked[GUITAR_6_STD.id].name2pos = ePlaces.map(([st, f]) => idx(st, f));
  };
  const hl = (root: HTMLElement) => [...root.querySelectorAll("line.string")].indexOf(root.querySelector("line.string.hl")!);
  const greens = (root: HTMLElement) => root.querySelectorAll("[data-board] circle.mark.correct").length;
  const hit = (root: HTMLElement, s: number, f: number) => root.querySelectorAll("[data-board] rect.hit")[s * 13 + f].dispatchEvent(new Event("mousedown"));

  it("the same pitch counts once per string, in string order", async () => {
    const { root, app } = mount(deps(), onlyE);
    await start();
    expect(root.querySelector("[data-stage] .big")!.textContent).toBe("E");
    expect(hl(root)).toBe(0);
    const steps: [number, number][] = [[40, 0], [52, 1], [52, 2], [52, 3], [64, 4], [64, 5], [64, 5]];
    steps.forEach(([midi, string], i) => {
      pluck(midi);
      expect(greens(root), `after pluck ${i + 1}`).toBe(i + 1);
      expect(hl(root), `after pluck ${i + 1}`).toBe(string);
    });
    expect(attempts(app)).toHaveLength(0);
    pluck(76);
    expect(attempts(app)).toHaveLength(1);
    expect(attempts(app)[0].correct).toBe(true);
  });

  it("a place on a later string is ignored until its string", async () => {
    const { root, app } = mount(deps(), onlyE);
    await start();
    pluck(64); // E₄ belongs to G, B and e — not to the low E string
    expect(greens(root)).toBe(0);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong")).toHaveLength(0);
    expect(hl(root)).toBe(0);
    expect(attempts(app)).toHaveLength(0);
  });

  it("a wrong note is a miss on the current string; a correction click drops it", async () => {
    const { root, app } = mount(deps(), onlyE);
    await start();
    pluck(41); // F₂: low E string fret 1
    expect(root.querySelectorAll("[data-board] circle.mark.wrong")).toHaveLength(1);
    for (const m of [40, 52, 52, 52, 64, 64, 64, 76]) pluck(m);
    expect(attempts(app)[0].correct).toBe(false);
    hit(root, 0, 1); // the red place: it was a misdetection
    expect(attempts(app).at(-1)).toMatchObject({ correct: true, corrected: true });
  });

  it("a brushed neighbour string loses the window to a right-name note", async () => {
    const { root, app } = mount(deps(), onlyE);
    await start();
    signal = quiet;
    tick();
    signal = tone(hz(55)); // G₃ brushed: fret 15 on low E, outside the card
    for (let i = 0; i < 4; i++) tick();
    signal = tone(hz(64)); // the same pluck settles on E₄, a later string's place, inside the 150 ms window
    for (let i = 0; i < 12; i++) tick();
    for (const m of [40, 52, 52, 52, 64, 64, 64, 76]) pluck(m);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong")).toHaveLength(0);
    expect(attempts(app)[0].correct).toBe(true);
  });
});
