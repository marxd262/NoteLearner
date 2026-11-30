// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { sessionPage } from "./session";

function key(k: string, extra: Partial<KeyboardEventInit> = {}) {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...extra }));
}

let cleanup: (() => void) | void;
afterEach(() => cleanup?.());

function mount(mode: "learn" | "weak", setup?: (s: ReturnType<typeof defaultState>) => void) {
  const state = defaultState();
  state.settings.cardTypes = ["pos2name"];
  setup?.(state);
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage(mode)(root, app);
  return { root, app };
}

const attempts = (app: { state: ReturnType<typeof defaultState> }) =>
  Object.values(app.state.cards).reduce((n, c) => n + c.attempts.length, 0);

describe("sessionPage", () => {
  it("records one attempt per answer and ignores keys during feedback", () => {
    const { app } = mount("learn");
    key(" ");
    key("c");
    expect(attempts(app)).toBe(1);
    expect(app.save).toHaveBeenCalled();
    key("d"); // during feedback: does nothing
    expect(attempts(app)).toBe(1);
    key(" "); // confirm → next question
    key("e");
    expect(attempts(app)).toBe(2);
  });
  it("ignores key repeat", () => {
    const { app } = mount("learn");
    key(" ");
    key("c", { repeat: true });
    expect(attempts(app)).toBe(0);
  });
  it("pauses and discards the question when the tab is hidden", () => {
    const { app, root } = mount("learn");
    key(" ");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    key("c");
    expect(attempts(app)).toBe(0);
    expect(root.textContent).toContain("Pausiert");
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });
  it("name2pos: ignores clicks on other strings, records clicks on the target string", () => {
    const { app, root } = mount("learn", (s) => {
      s.settings.cardTypes = ["name2pos"];
    });
    key(" ");
    const hl = root.querySelector("line.string.hl")!;
    const lines = [...root.querySelectorAll("line.string")];
    const target = lines.indexOf(hl); // index = string (0 = low E)
    const hits = root.querySelectorAll("rect.hit");
    const other = (target + 1) % 6;
    hits[other * 13 + 3].dispatchEvent(new Event("mousedown"));
    expect(attempts(app)).toBe(0);
    root.querySelectorAll("rect.hit")[target * 13 + 3].dispatchEvent(new Event("mousedown"));
    expect(attempts(app)).toBe(1);
  });
  it("Escape ends the session", () => {
    const { root } = mount("learn");
    key(" ");
    key("Escape");
    expect(root.textContent).toContain("Space zum Starten");
  });
  it("locks only on lowering the target time", () => {
    const { app, root } = mount("learn", (s) => {
      s.unlocked["gtr6-std"].pos2name = [...Array(14).keys()];
    });
    const input = root.querySelector<HTMLInputElement>("[data-target='pos2name']")!;
    input.value = "4";
    input.dispatchEvent(new Event("change"));
    expect(app.state.unlocked["gtr6-std"].pos2name).toHaveLength(14);
    input.value = "2";
    input.dispatchEvent(new Event("change"));
    expect(app.state.unlocked["gtr6-std"].pos2name).toHaveLength(12);
    expect(app.state.settings.targetMs.pos2name).toBe(2000);
  });
});
