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

describe("popovers and chips", () => {
  const q = <T extends HTMLElement = HTMLElement>(root: HTMLElement, sel: string) => root.querySelector<T>(sel)!;
  it("popover buttons announce what they open", () => {
    const { root } = mount();
    const pick = q(root, ".multi-btn");
    expect(pick.getAttribute("aria-haspopup")).toBe("dialog");
    expect(pick.getAttribute("aria-controls")).toBe(q(root, ".multi-pop").id);
    expect(q(root, ".multi-pop").id).toBe("session-types");
    for (const sel of ["[data-settings-btn]", "[data-chip-target]", "[data-chip-auto]"]) {
      expect(q(root, sel).getAttribute("aria-haspopup")).toBe("dialog");
      expect(q(root, sel).getAttribute("aria-controls")).toBe("session-settings");
    }
    q(root, "[data-chip-auto]").click();
    expect(q(root, "[data-chip-auto]").getAttribute("aria-expanded")).toBe("true");
    key("Escape");
    expect(q(root, "[data-chip-auto]").getAttribute("aria-expanded")).toBe("false");
  });
  it("a ticked type keeps focus while the picker is open; Escape closes it and returns focus to the button", () => {
    const { root } = mount();
    q(root, ".multi-btn").click();
    const box = q<HTMLInputElement>(root, '.multi-pop input[value="name2pos"]');
    box.focus();
    box.click();
    expect(document.activeElement).toBe(box);
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(q(root, ".multi-pop").hidden).toBe(true);
    expect(document.activeElement).toBe(q(root, ".multi-btn"));
  });
  it("opening settings from a chip closes the picker", () => {
    const { root } = mount();
    q(root, ".multi-btn").click();
    q(root, "[data-chip-target]").click();
    expect(q(root, ".multi-pop").hidden).toBe(true);
    expect(q(root, "[data-settings]").hidden).toBe(false);
  });
  it("a change event on Auto-Weiter while its timer runs does not restart the timer", () => {
    vi.useFakeTimers();
    const { root } = mount((s) => (s.settings.autoNextBy.keyboard = { on: true, okMs: 2000, badMs: 2000 }));
    key(" ");
    key("c");
    const bar = q(root, "[data-autobar]");
    vi.advanceTimersByTime(1500);
    expect(bar.hasAttribute("data-running")).toBe(true);
    q(root, "[data-autonext]").dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(600);
    expect(bar.hasAttribute("data-running")).toBe(false); // moved on at the original deadline
  });
});
