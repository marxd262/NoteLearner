// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { unlockOrder } from "../core/cards";
import { GUITAR_6_STD, noteLabel, pitchClass } from "../core/instrument";
import { defaultState } from "../core/store";
import { sessionPage } from "./session";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
});

/** One unlocked pos2name card, so the right and a wrong key are known. */
function mount(auto: { on: boolean; okMs: number; badMs: number } = { on: true, okMs: 800, badMs: 1500 }) {
  vi.useFakeTimers();
  const state = defaultState();
  state.settings.cardTypes = ["pos2name"];
  state.unlocked[GUITAR_6_STD.id].pos2name = [0];
  state.settings.autoNextBy.keyboard = auto;
  const p = unlockOrder(GUITAR_6_STD)[0];
  const pc = pitchClass(GUITAR_6_STD, p.string, p.fret);
  const right = noteLabel(pc, "sharp", "en").toLowerCase();
  const wrong = noteLabel((pc + 2) % 12, "sharp", "en").toLowerCase().replace("♯", "");
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage("learn")(root, app);
  const inFeedback = () => !root.querySelector<HTMLElement>("[data-next]")!.hidden;
  const bar = () => root.querySelector<HTMLElement>("[data-autobar]")!;
  return { root, app, right: right.replace("♯", ""), wrong, inFeedback, bar };
}

describe("auto-next per input with a timer bar", () => {
  it("uses the keyboard times: next question after 800 ms when right", () => {
    const { right, inFeedback } = mount();
    key(" ");
    key(right);
    vi.advanceTimersByTime(799);
    expect(inFeedback()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(inFeedback()).toBe(false);
  });

  it("wrong waits badMs; the bar runs with that duration", () => {
    const { wrong, inFeedback, bar } = mount();
    key(" ");
    key(wrong);
    expect(bar().hasAttribute("data-running")).toBe(true);
    expect(bar().style.animationDuration).toBe("1500ms");
    vi.advanceTimersByTime(1499);
    expect(inFeedback()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(inFeedback()).toBe(false);
  });

  const move = (el: Element, x: number, y = 100) => el.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: true }));

  it("a small movement on the board after answering does not hold auto-next", () => {
    const { root, right, inFeedback, bar } = mount();
    const board = root.querySelector("[data-board]")!;
    key(" ");
    move(board, 100); // the pointer rests on the board
    key(right);
    move(board, 106, 104); // a twitch of the hand: 7 px
    expect(bar().hasAttribute("data-paused")).toBe(false);
    vi.advanceTimersByTime(800);
    expect(inFeedback()).toBe(false);
  });

  it("a clear movement on the board holds until the pointer leaves it, then resumes with the remaining time", () => {
    const { root, right, inFeedback, bar } = mount();
    const board = root.querySelector("[data-board]")!;
    key(" ");
    move(board, 100);
    key(right);
    vi.advanceTimersByTime(400);
    move(board, 130); // 30 px: on purpose
    expect(bar().hasAttribute("data-paused")).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(inFeedback()).toBe(true); // no automatic resume while it stays on the board
    board.dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(399);
    expect(inFeedback()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(inFeedback()).toBe(false);
  });

  it("the evaluation text and the result line no longer hold auto-next", () => {
    const { root, right, inFeedback, bar } = mount();
    key(" ");
    key(right);
    for (const sel of ["[data-eval]", "[data-stats]"]) {
      move(root.querySelector(sel)!, 0);
      move(root.querySelector(sel)!, 200, 300);
    }
    expect(bar().hasAttribute("data-paused")).toBe(false);
    vi.advanceTimersByTime(800);
    expect(inFeedback()).toBe(false);
  });

  it("P pauses during the evaluation; the evaluation stays visible; Space brings a new question", () => {
    const { root, right, inFeedback } = mount();
    key(" ");
    key(right);
    const evaluation = root.querySelector<HTMLElement>("[data-eval]")!;
    const shown = evaluation.innerHTML;
    key("p");
    vi.advanceTimersByTime(3000);
    expect(root.querySelector("[data-stage]")!.textContent).toContain("Pausiert");
    expect(evaluation.hidden).toBe(false);
    expect(evaluation.innerHTML).toBe(shown);
    expect(root.querySelectorAll("[data-board] circle.mark").length).toBeGreaterThan(0); // the answer's marks stay
    key(" ");
    expect(inFeedback()).toBe(false);
    expect(root.querySelector("[data-stage]")!.textContent).not.toContain("Pausiert");
  });

  it("P pauses while asking and shows the previous question's evaluation", () => {
    const { root, right } = mount();
    key(" ");
    key(right);
    key(" "); // next question
    key("p");
    expect(root.querySelector("[data-stage]")!.textContent).toContain("Pausiert");
    expect(root.querySelector<HTMLElement>("[data-eval]")!.hidden).toBe(false);
  });

  it("P before any answer pauses without an evaluation", () => {
    const { root } = mount();
    key(" ");
    key("p");
    expect(root.querySelector("[data-stage]")!.textContent).toContain("Pausiert");
    expect(root.querySelector<HTMLElement>("[data-eval]")!.hidden).toBe(true);
  });

  it("the pause key is shown while practising", () => {
    const { root } = mount();
    const hint = () => root.querySelector<HTMLElement>("[data-pausehint]")!;
    expect(hint().hidden).toBe(true);
    key(" ");
    expect(hint().hidden).toBe(false);
    expect(hint().textContent).toContain("P");
  });

  it("Space goes on at once while the timer runs", () => {
    const { right, inFeedback } = mount();
    key(" ");
    key(right);
    key(" ");
    expect(inFeedback()).toBe(false);
  });

  it("changing the times saves them for the active input", () => {
    const { root, app } = mount();
    const ok = root.querySelector<HTMLInputElement>("[data-auto-ok]")!;
    expect(ok.value).toBe("0.8");
    ok.value = "1.5";
    ok.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.autoNextBy.keyboard.okMs).toBe(1500);
    expect(app.save).toHaveBeenCalled();
  });

  it("without auto-next the bar stays empty but is there", () => {
    const { right, bar, inFeedback } = mount({ on: false, okMs: 800, badMs: 1500 });
    key(" ");
    key(right);
    expect(bar()).not.toBeNull();
    expect(bar().hasAttribute("data-running")).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(inFeedback()).toBe(true);
  });
});

describe("pointer hold (review fix)", () => {
  it("a pointer resting on the result line does not hold the next evaluations", () => {
    const { root, right, inFeedback } = mount();
    root.querySelector("[data-stats]")!.dispatchEvent(new MouseEvent("mouseenter")); // resting, never moving
    key(" ");
    key(right);
    vi.advanceTimersByTime(800);
    expect(inFeedback()).toBe(false);
  });
});
