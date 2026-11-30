// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { homePage } from "./home";
import { sessionPage } from "./session";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
});

function mount(mode: "learn" | "weak", save: () => boolean = () => true) {
  const state = defaultState();
  state.settings.cardTypes = ["pos2name"];
  const app = { state, save: vi.fn(save) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage(mode)(root, app);
  return { root, app };
}
const attempts = (app: { state: ReturnType<typeof defaultState> }) =>
  Object.values(app.state.cards).reduce((n, c) => n + c.attempts.length, 0);
const target = (root: HTMLElement) => {
  const m = root.querySelector("[data-board] circle.mark.target");
  return m ? `${m.getAttribute("cx")},${m.getAttribute("cy")}` : null;
};

describe("confirm phase", () => {
  it("waits for Space, shows Weiter button and evaluation", () => {
    vi.useFakeTimers();
    const { root, app } = mount("learn");
    key(" ");
    key("c");
    vi.advanceTimersByTime(5000);
    expect(attempts(app)).toBe(1);
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(false);
    const ev = root.querySelector<HTMLElement>("[data-eval]")!;
    expect(ev.hidden).toBe(false);
    expect(ev.textContent).toContain("frei");
    expect(ev.textContent).toContain("Nächste:");
    expect(ev.textContent).toContain("Voraussichtlich");
    expect(ev.querySelector("svg.fretboard")).not.toBeNull();
    root.querySelector<HTMLButtonElement>("[data-next]")!.click();
    expect(target(root)).not.toBeNull();
    expect(root.querySelector<HTMLElement>("[data-eval]")!.hidden).toBe(true);
  });
  it("ignores fretboard clicks while waiting", () => {
    const { root, app } = mount("learn");
    key(" ");
    key("c");
    root.querySelector("[data-board] rect.hit")!.dispatchEvent(new Event("mousedown"));
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(false);
    expect(attempts(app)).toBe(1);
  });
  it("Esc ends the session while waiting", () => {
    const { root } = mount("learn");
    key(" ");
    key("c");
    key("Escape");
    expect(root.textContent).toContain("Space zum Starten");
  });
  it("Auto-Weiter continues after 800 ms", () => {
    vi.useFakeTimers();
    const { root, app } = mount("learn");
    const cb = root.querySelector<HTMLInputElement>("[data-autonext]")!;
    cb.checked = true;
    cb.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.autoNextBy.keyboard.on).toBe(true);
    key(" ");
    key("c");
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(false);
    vi.advanceTimersByTime(1600);
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(true);
  });
  it("weak mode shows the weak list instead of the unlock outlook", () => {
    const { root } = mount("weak");
    key(" ");
    key("c");
    const ev = root.querySelector<HTMLElement>("[data-eval]")!;
    expect(ev.textContent).not.toContain("Nächste:");
    expect(ev.textContent).toContain("Schwächste");
  });
  it("keeps running when saving fails", () => {
    const { app } = mount("learn", () => false);
    key(" ");
    key("c");
    key(" ");
    key("d");
    expect(attempts(app)).toBe(2);
  });
});

describe("home storage warning", () => {
  it("warns above 80 % usage", () => {
    const state = defaultState();
    const big = Array.from({ length: 220_000 }, (_, i) => ({ ts: 1764500000000 + i * 1000, ms: 1234, correct: true }));
    state.cards.x = { attempts: big, total: big.length, wrong: 0, firstSeen: 0 };
    const root = document.createElement("div");
    homePage(root, { state, save: vi.fn(() => true) });
    expect(root.textContent).toContain("Speicher fast voll");
  });
  it("no warning for a fresh state", () => {
    const root = document.createElement("div");
    homePage(root, { state: defaultState(), save: vi.fn(() => true) });
    expect(root.textContent).not.toContain("Speicher fast voll");
  });
});
