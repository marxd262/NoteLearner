// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { unlockOrder } from "../core/cards";
import { GUITAR_6_STD, noteLabel, pitchClass } from "../core/instrument";
import { type AppState, defaultState } from "../core/store";
import { sessionPage } from "./session";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const NAME_TO_PC = new Map<string, number>();
for (let pc = 0; pc < 12; pc++) for (const p of ["sharp", "flat"] as const) NAME_TO_PC.set(noteLabel(pc, p, "en"), pc);
let cleanup: (() => void) | void;
afterEach(() => {
  vi.restoreAllMocks();
  cleanup?.();
  cleanup = undefined;
});

function mount(mode: "learn" | "weak" = "learn", patch: (s: AppState) => void = () => {}) {
  const state = defaultState();
  state.settings.answerInput = "keyboard";
  state.settings.cardTypes = ["allnote"];
  state.unlocked[GUITAR_6_STD.id].name2pos = [...unlockOrder(GUITAR_6_STD).keys()];
  patch(state);
  const voice = { play: vi.fn(), stop: vi.fn(), dispose: vi.fn() };
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage(mode, { voice })(root, app);
  return { root, app, voice };
}
const asked = (root: HTMLElement) => NAME_TO_PC.get(root.querySelector("[data-stage] .big")!.textContent!)!;
const places = (pc: number) => {
  const out: [number, number][] = [];
  for (let s = 0; s < 6; s++) for (let f = 0; f <= 12; f++) if (pitchClass(GUITAR_6_STD, s, f) === pc) out.push([s, f]);
  return out;
};
const click = (root: HTMLElement, s: number, f: number) => root.querySelectorAll("rect.hit")[s * 13 + f].dispatchEvent(new Event("mousedown"));
const attempts = (app: { state: AppState }) => Object.values(app.state.cards).flatMap((c) => c.attempts);

describe("Alle Stellen by click", () => {
  it("asks a note over the whole neck", () => {
    const { root } = mount();
    key(" ");
    expect(NAME_TO_PC.has(root.querySelector("[data-stage] .big")!.textContent!)).toBe(true);
    expect(root.querySelector("[data-stage] .sub")!.textContent).toBe("Bund 0–12 · alle Stellen");
  });

  it("clicking every place finishes the card right", () => {
    const { root, app } = mount();
    key(" ");
    const all = places(asked(root));
    all.slice(0, -1).forEach(([s, f]) => click(root, s, f));
    expect(attempts(app)).toHaveLength(0); // not done yet
    click(root, ...all.at(-1)!);
    expect(attempts(app)).toHaveLength(1);
    expect(attempts(app)[0].correct).toBe(true);
    expect(Object.keys(app.state.cards)[0]).toMatch(/^gtr6-std:allnote:\d+$/);
  });

  it("a wrong click makes it wrong and is marked red", () => {
    const { root, app } = mount();
    key(" ");
    const pc = asked(root);
    const wrongFret = [...Array(13).keys()].find((f) => pitchClass(GUITAR_6_STD, 0, f) !== pc)!;
    click(root, 0, wrongFret);
    for (const [s, f] of places(pc)) click(root, s, f);
    expect(attempts(app)[0].correct).toBe(false);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong").length).toBeGreaterThanOrEqual(1);
  });

  it("a repeat click is ignored; each registered click sounds its place", () => {
    const { root, voice } = mount();
    key(" ");
    const [s, f] = places(asked(root))[0];
    click(root, s, f);
    click(root, s, f);
    expect(voice.play.mock.calls).toEqual([[s, f]]);
  });

  it("the outlook names the free count", () => {
    const { root } = mount();
    key(" ");
    for (const [s, f] of places(asked(root))) click(root, s, f);
    expect(root.querySelector("[data-eval]")!.textContent).toContain("Alle Stellen: 12 / 12 frei");
  });

  it("Weak Spots with only Alle Stellen asks area cards", () => {
    const { root } = mount("weak");
    key(" ");
    expect(root.querySelector("[data-stage] .sub")!.textContent).toBe("Bund 0–12 · alle Stellen");
  });
});

describe("Alle Stellen edge cases", () => {
  it("a slow answer on a long card is still recorded", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { root, app } = mount();
    key(" ");
    now = 70_000; // over 60 s, but under 15 s per place
    places(asked(root)).forEach(([s, f]) => click(root, s, f));
    expect(attempts(app)).toHaveLength(1);
    expect(attempts(app)[0].ms).toBe(70_000);
  });

  it("an answer after walking away is still not recorded", () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { root, app } = mount();
    key(" ");
    now = 200_000;
    places(asked(root)).forEach(([s, f]) => click(root, s, f));
    expect(attempts(app)).toHaveLength(0);
  });

  it("with nothing free, the stage says so and Space does not break", () => {
    const { root } = mount("learn", (s) => (s.unlocked[GUITAR_6_STD.id].name2pos = []));
    expect(root.querySelector("[data-stage]")!.textContent).toContain("Für die gewählten Kartenarten ist noch nichts frei");
    expect(() => key(" ")).not.toThrow();
    expect(root.querySelector("[data-stage]")!.textContent).toContain("Für die gewählten Kartenarten ist noch nichts frei");
  });
});
