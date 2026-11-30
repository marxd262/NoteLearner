// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUITAR_6_STD } from "../core/instrument";
import { defaultState, parseImport, type AppState } from "../core/store";
import { renderFretboard } from "./fretboard";
import { dataPage } from "./data";
import { sessionPage } from "./session";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("import validation", () => {
  const base = (unlocked: unknown, cards: unknown = {}) =>
    parseImport(JSON.stringify({ version: 1, settings: {}, unlocked: { "gtr6-std": unlocked }, cards })) as AppState;
  it("drops out-of-range indices and always keeps the start set", () => {
    const s = base({ pos2name: [0, 13, 999, -1], name2pos: [] });
    expect(s.unlocked["gtr6-std"].pos2name).toEqual([...Array(12).keys(), 13]);
    expect(s.unlocked["gtr6-std"].name2pos).toEqual([...Array(12).keys()]);
  });
  it("drops malformed attempts", () => {
    const s = base({ pos2name: [], name2pos: [] }, {
      a: { attempts: [null, { ts: 1, ms: 500, correct: true }, { ts: 1, ms: "x", correct: true }], total: 3, wrong: 0, firstSeen: 1 },
    });
    expect(s.cards.a.attempts).toEqual([{ ts: 1, ms: 500, correct: true }]);
  });
});

describe("pause during feedback", () => {
  it("resumes with a new card, not the one just answered", () => {
    const state = defaultState();
    state.settings.cardTypes = ["pos2name"];
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = sessionPage("learn")(root, { state, save: vi.fn() });
    key(" ");
    const pos = () => {
      const m = root.querySelector("circle.mark.target")!;
      return `${m.getAttribute("cx")},${m.getAttribute("cy")}`;
    };
    const answered = pos();
    key("c"); // → feedback
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    key(" ");
    expect(pos()).not.toBe(answered);
  });
});

describe("focus leaves controls", () => {
  it("a control in the type picker keeps focus while it is open and loses it when the picker closes", () => {
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = sessionPage("learn")(root, { state: defaultState(), save: vi.fn() });
    root.querySelector<HTMLButtonElement>(".multi-btn")!.click();
    const box = root.querySelector<HTMLInputElement>("[data-types] input[value='zone']")!;
    box.focus();
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.activeElement).toBe(box);
    document.body.click(); // outside: the picker closes, keys answer again
    expect(root.querySelector<HTMLElement>(".multi-pop")!.contains(document.activeElement)).toBe(false);
  });
  it("a fretboard mousedown blurs the focused input", () => {
    const input = document.createElement("input");
    const svg = renderFretboard(GUITAR_6_STD, { onFretClick: () => {} });
    document.body.replaceChildren(input, svg);
    input.focus();
    svg.querySelector("rect.hit")!.dispatchEvent(new Event("mousedown"));
    expect(document.activeElement).not.toBe(input);
  });
});

describe("hidden attribute", () => {
  it("styles.css enforces [hidden]", () => {
    expect(readFileSync("src/styles.css", "utf8")).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  });
});

describe("export", () => {
  it("does not revoke the download URL synchronously", () => {
    vi.useFakeTimers();
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    const root = document.createElement("div");
    dataPage(root, { state: defaultState(), save: vi.fn(() => true) });
    root.querySelector<HTMLButtonElement>("[data-export]")!.click();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });
});
