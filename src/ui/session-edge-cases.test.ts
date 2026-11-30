// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseKey } from "../core/input";
import { defaultState } from "../core/store";
import { sessionPage } from "./session";

const key = (k: string, extra: Partial<KeyboardEventInit> = {}) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...extra }));
let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
});

function mount(setup?: (s: ReturnType<typeof defaultState>) => void) {
  const state = defaultState();
  state.settings.cardTypes = ["pos2name"];
  setup?.(state);
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage("learn")(root, app);
  return { root, app };
}
const attempts = (s: ReturnType<typeof defaultState>) => Object.values(s.cards).flatMap((c) => c.attempts);

describe("double Space", () => {
  it("a second quick Space after confirming does not pause the new question", () => {
    vi.useFakeTimers();
    const { root } = mount();
    key(" ");
    key("c");
    key(" "); // confirm → next question
    vi.advanceTimersByTime(100);
    key(" "); // bounce
    expect(root.textContent).not.toContain("Pausiert");
    vi.advanceTimersByTime(1000);
    key(" "); // deliberate pause later still works
    expect(root.textContent).toContain("Pausiert");
  });
});

describe("modifier shortcuts", () => {
  it("Ctrl/Alt/Meta + letter are not answers", () => {
    const z = { pending: 0 as const };
    for (const m of ["ctrlKey", "altKey", "metaKey"])
      expect(parseKey(z, { key: "f", shiftKey: false, repeat: false, [m]: true }).handled).toBe(false);
  });
  it("Ctrl+F in a session records nothing", () => {
    const { app } = mount();
    key(" ");
    key("f", { ctrlKey: true });
    expect(attempts(app.state)).toHaveLength(0);
  });
});

describe("settings during the confirm phase", () => {
  it("switching Auto-Weiter on while waiting continues automatically; off stops it", () => {
    vi.useFakeTimers();
    const { root } = mount();
    key(" ");
    key("c");
    const cb = root.querySelector<HTMLInputElement>("[data-autonext]")!;
    cb.checked = true;
    cb.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(1600);
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(true);
    key("c");
    cb.checked = false;
    cb.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(3000);
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(false);
  });
  it("changing the target while waiting refreshes the evaluation", () => {
    const { root } = mount((s) => (s.unlocked["gtr6-std"].pos2name = [...Array(14).keys()]));
    key(" ");
    key("c");
    expect(root.querySelector("[data-eval]")!.textContent).toContain("14 / 78 frei");
    const input = root.querySelector<HTMLInputElement>("[data-target='pos2name']")!;
    input.value = "2";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector("[data-eval]")!.textContent).toContain("12 / 78 frei");
  });
});

describe("forced repeat respects the current pool", () => {
  it("a missed card does not come back after its direction was filtered out", () => {
    const { root, app } = mount((s) => (s.settings.cardTypes = ["pos2name"]));
    key(" ");
    key("x"); // not handled
    // answer wrong on purpose: E♯ is never right
    key("#");
    key("e");
    const box = (v: string) => root.querySelector<HTMLInputElement>(`[data-types] input[value="${v}"]`)!;
    box("name2pos").checked = true;
    box("name2pos").dispatchEvent(new Event("change", { bubbles: true }));
    box("pos2name").checked = false;
    box("pos2name").dispatchEvent(new Event("change", { bubbles: true }));
    for (let i = 0; i < 6; i++) {
      expect(root.querySelector("[data-board] line.string.hl")).not.toBeNull(); // name2pos question
      root.querySelector<HTMLElement>("[data-board] line.string.hl")!; // keep going by answering via click
      const hl = [...root.querySelectorAll("[data-board] line.string")].findIndex((l) => l.classList.contains("hl"));
      root.querySelectorAll("[data-board] rect.hit")[hl * 13].dispatchEvent(new Event("mousedown"));
      key(" ");
    }
    expect(attempts(app.state).length).toBe(7);
  });
});

describe("target overshoot", () => {
  it("raising the target again restores cards locked by an overshoot that sit at the new value", () => {
    const { root, app } = mount((s) => {
      s.unlocked["gtr6-std"].pos2name = [...Array(14).keys()];
      // position 12 sits at 2.5 s but not at 2.0 s
      const id = "gtr6-std:pos2name:0:5";
      s.cards[id] = { attempts: [0, 1, 2].map((i) => ({ ts: i, ms: 2200, correct: true })), total: 3, wrong: 0, firstSeen: 0 };
    });
    const input = root.querySelector<HTMLInputElement>("[data-target='pos2name']")!;
    input.value = "2";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.unlocked["gtr6-std"].pos2name).toHaveLength(12);
    input.value = "2.5";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.unlocked["gtr6-std"].pos2name).toEqual([...Array(13).keys()]);
  });
});

describe("explicit pauses stop auto tracking", () => {
  it("Space-pause and Esc in a session call pauseTracking", () => {
    vi.useFakeTimers();
    const state = defaultState();
    state.settings.cardTypes = ["pos2name"];
    const pauseTracking = vi.fn();
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = sessionPage("learn")(root, { state, save: vi.fn(() => true), pauseTracking });
    key(" ");
    vi.advanceTimersByTime(1000);
    key(" "); // pause
    expect(pauseTracking).toHaveBeenCalledTimes(1);
    key("Escape");
    expect(pauseTracking).toHaveBeenCalledTimes(2);
  });
});
