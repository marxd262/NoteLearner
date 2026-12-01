// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { unlockOrder } from "../core/cards";
import { GUITAR_6_STD, noteLabel } from "../core/instrument";
import { defaultState } from "../core/store";
import { sessionPage } from "./session";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const OPEN = [40, 45, 50, 55, 59, 64]; // low E … high e
let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  vi.restoreAllMocks();
});

function mount(mode: "learn" | "weak" = "learn", only?: number) {
  const state = defaultState();
  state.settings.cardTypes = ["text2name"];
  if (only !== undefined) state.unlocked["gtr6-std"].pos2name = [only]; // one fretted position: the question is known
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage(mode)(root, app);
  return { root, app };
}
const prompt = (root: HTMLElement) => root.querySelector("[data-prompt]")?.textContent ?? "";
/** String index (0 = low E) and fret named by the prompt. */
function asked(root: HTMLElement): { string: number; fret: number } {
  const p = prompt(root);
  const k = Number(/Saite (\d)/.exec(p)![1]);
  const f = /Bund (\d+)/.exec(p);
  return { string: 6 - k, fret: f ? Number(f[1]) : 0 };
}
/** Clicks the name button of the note at the asked place (right) or a neighbour (wrong). */
function answer(root: HTMLElement, right: boolean) {
  const a = asked(root);
  const pc = (OPEN[a.string] + a.fret + (right ? 0 : 1)) % 12;
  const name = noteLabel(pc, "sharp", "en");
  const b = [...root.querySelectorAll<HTMLButtonElement>("[data-names] button")].find((x) => x.textContent!.split("/")[0] === name)!;
  b.dispatchEvent(new Event("mousedown"));
}
const marks = (root: HTMLElement) => root.querySelectorAll("[data-board] circle.mark").length;

describe("text → name in Karten", () => {
  it("asks with text only: no mark on the board, name buttons ready", () => {
    const { root } = mount();
    key(" ");
    expect(prompt(root)).toMatch(/^(Saite \d · Bund \d+|Bund \d+ · Saite \d|leere Saite \d)$/);
    expect(marks(root)).toBe(0);
    expect(root.querySelector<HTMLElement>("[data-names]")!.hidden).toBe(false);
  });

  it("the right name is right; the board then shows the place and all same notes", () => {
    const { root, app } = mount();
    key(" ");
    answer(root, true);
    expect(Object.values(app.state.cards)[0].attempts[0].correct).toBe(true);
    expect(marks(root)).toBeGreaterThanOrEqual(2);
    expect(prompt(root)).not.toBe(""); // the question stays readable next to the answer
  });

  it("a wrong name is wrong", () => {
    const { root, app } = mount();
    key(" ");
    answer(root, false);
    expect(Object.values(app.state.cards)[0].attempts[0].correct).toBe(false);
  });

  it("a text → name answer has its own statistics", () => {
    const { root, app } = mount();
    const before = [...app.state.unlocked["gtr6-std"].pos2name];
    key(" ");
    answer(root, true);
    expect(Object.keys(app.state.cards)).toHaveLength(1);
    expect(Object.keys(app.state.cards)[0]).toMatch(/^gtr6-std:text2name:\d:\d+$/);
    expect(app.state.unlocked["gtr6-std"].pos2name).toEqual(before);
  });

  it("the order of string and fret varies between questions", () => {
    const seen = new Set<string>();
    for (const r of [0.1, 0.9]) {
      vi.spyOn(Math, "random").mockReturnValue(r);
      const { root } = mount("learn", unlockOrder(GUITAR_6_STD).findIndex((p) => p.fret > 0));
      key(" ");
      seen.add(prompt(root).startsWith("Saite") ? "string" : "fret");
      cleanup?.();
      cleanup = undefined;
      vi.restoreAllMocks();
    }
    expect(seen).toEqual(new Set(["string", "fret"]));
  });

  it("after a text → name answer the overview shows the text → name board", () => {
    const { root } = mount("learn", unlockOrder(GUITAR_6_STD).findIndex((p) => p.fret > 0));
    key(" ");
    answer(root, true);
    const heads = [...root.querySelectorAll("[data-eval] h2")].map((h) => h.textContent);
    expect(heads.at(-1)).toContain("Text → Name");
    // the one answered text card is coloured by its own result; position → name was never answered
    const coloured = [...root.querySelectorAll("[data-eval] circle.mark.heat")].filter((m) => m.outerHTML.includes("hsl("));
    expect(coloured).toHaveLength(1);
  });

  it("Weak Spots with only text → name asks text → name cards", () => {
    const { root } = mount("weak");
    key(" ");
    expect(prompt(root)).not.toBe("");
  });
});
