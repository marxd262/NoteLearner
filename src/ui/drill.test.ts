// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { createDrillPage } from "./drill";

function fakeCtx() {
  return {
    currentTime: 0,
    destination: {},
    close: vi.fn(async () => {}),
    createOscillator: () => ({ frequency: {}, connect: (x: unknown) => x, start() {}, stop() {} }),
    createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x }),
  } as unknown as AudioContext;
}
const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
});

function mount(step: 1 | 2 | 3 | 4 | 5 | 6 = 1) {
  const state = defaultState();
  state.settings.drill.step = step;
  const app = { state, save: vi.fn() };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = createDrillPage(fakeCtx)(root, app);
  return { root, app };
}

describe("drill page", () => {
  it("step 1 shows a natural note, all its positions and the string sequence", () => {
    const { root } = mount(1);
    expect(["A", "B", "C", "D", "E", "F", "G"]).toContain(root.querySelector("[data-note]")!.textContent);
    expect(root.querySelectorAll("circle.mark.same").length).toBeGreaterThanOrEqual(6);
    expect(root.querySelector("[data-seq]")!.textContent).toBe("6 5 4 3 2 1 2 3 4 5");
  });
  it("R toggles random string order and saves", () => {
    const { root, app } = mount(1);
    key("r");
    expect(app.state.settings.drill.stringOrder).toBe("random");
    expect(app.save).toHaveBeenCalled();
    expect(root.querySelector("[data-seq]")!.textContent).not.toBe("6 5 4 3 2 1 2 3 4 5");
  });
  it("PageDown/PageUp change the step and persist it", () => {
    const { root, app } = mount(1);
    key("PageDown");
    expect(app.state.settings.drill.step).toBe(2);
    expect(root.textContent).toContain("Weiter nach 3× fehlerfrei");
    key("PageUp");
    expect(app.state.settings.drill.step).toBe(1);
  });
  it("step 2: Space starts the metronome, beats show note and string; Space stops", () => {
    vi.useFakeTimers();
    const { root, app } = mount(2);
    app.state.settings.drill.bpm = 200; // fake clock is frozen: 1.5 s lookahead must reach beat 4
    key(" ");
    vi.advanceTimersByTime(5 * 1500); // fake ctx time stays 0 → callbacks fire by timeout
    expect(root.querySelector("[data-string]")!.textContent).toMatch(/Saite [1-6]/);
    key(" ");
    expect(root.textContent).toContain("Space zum Starten");
  });
  it("step 6 shows the tempo page", () => {
    const { root } = mount(6);
    expect(root.textContent).toContain("Ziel: 80 BPM");
    root.querySelector<HTMLButtonElement>("[data-goto2]")!.click();
  });
});

describe("drill resume", () => {
  it("the preview shows the order that will play, and a restart continues at the same note", () => {
    vi.useFakeTimers();
    const { root, app } = mount(2);
    app.state.settings.drill.bpm = 200;
    const queue = () => [...root.querySelectorAll("[data-queue] button")].map((b) => b.textContent);
    const preview = queue();
    key(" ");
    vi.advanceTimersByTime(5 * 1500);
    expect(root.querySelector("[data-note]")!.textContent).toBe(preview[0]);
    key("ArrowRight");
    vi.advanceTimersByTime(3 * 1500);
    const playing = root.querySelector("[data-note]")!.textContent;
    expect(playing).toBe(preview[1]);
    key(" "); // stop
    key(" "); // start again
    vi.advanceTimersByTime(5 * 1500);
    expect(root.querySelector("[data-note]")!.textContent).toBe(playing);
  });
});

describe("drill stops auto tracking", () => {
  it("stopping the metronome calls pauseTracking", () => {
    vi.useFakeTimers();
    const state = defaultState();
    state.settings.drill.step = 2;
    const pauseTracking = vi.fn();
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = createDrillPage(fakeCtx)(root, { state, save: vi.fn(() => true), pauseTracking });
    key(" ");
    pauseTracking.mockClear();
    key(" ");
    expect(pauseTracking).toHaveBeenCalledTimes(1);
  });
});

describe("drill: the notes of the round are buttons", () => {
  const buttons = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>("[data-queue] button")];
  const cur = (root: HTMLElement) => root.querySelector("[data-queue] button.cur")!.textContent;
  it("the whole round of the step is shown, the current note marked", () => {
    expect(buttons(mount(2).root)).toHaveLength(7);
    expect(buttons(mount(3).root)).toHaveLength(10);
    expect(buttons(mount(4).root)).toHaveLength(9);
    const { root } = mount(2);
    expect(cur(root)).toBe(root.querySelector("[data-note]")!.textContent);
  });
  it("stopped: a click picks the note and Space starts there", () => {
    vi.useFakeTimers();
    const { root, app } = mount(2);
    app.state.settings.drill.bpm = 200;
    const pick = buttons(root)[4];
    pick.click();
    expect(cur(root)).toBe(pick.textContent);
    expect(root.querySelector("[data-note]")!.textContent).toBe(pick.textContent);
    key(" ");
    vi.advanceTimersByTime(5 * 1500);
    expect(root.querySelector("[data-note]")!.textContent).toBe(pick.textContent);
  });
  it("running: a click jumps to that note", () => {
    vi.useFakeTimers();
    const { root, app } = mount(2);
    app.state.settings.drill.bpm = 200;
    key(" ");
    vi.advanceTimersByTime(5 * 1500);
    const pick = buttons(root)[5];
    const label = pick.textContent;
    pick.click();
    vi.advanceTimersByTime(3 * 1500);
    expect(root.querySelector("[data-note]")!.textContent).toBe(label);
    expect(cur(root)).toBe(label);
  });
  it("stopped: → and ← move the selection", () => {
    const { root } = mount(2);
    const labels = buttons(root).map((b) => b.textContent);
    key("ArrowRight");
    key("ArrowRight");
    expect(cur(root)).toBe(labels[2]);
    key("ArrowLeft");
    expect(root.querySelector("[data-note]")!.textContent).toBe(labels[1]);
  });
  it("step 1: a click picks the note", () => {
    const { root } = mount(1);
    const pick = buttons(root)[3];
    pick.click();
    expect(root.querySelector("[data-note]")!.textContent).toBe(pick.textContent);
    expect(cur(root)).toBe(pick.textContent);
  });
});
