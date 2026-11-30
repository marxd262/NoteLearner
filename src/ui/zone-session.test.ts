// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { unlockOrder } from "../core/cards";
import { GUITAR_6_STD, pitchClass } from "../core/instrument";
import { defaultState } from "../core/store";
import { sessionPage } from "./session";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
let cleanup: (() => void) | void;
afterEach(() => cleanup?.());

function mount(types: ("pos2name" | "name2pos" | "zone")[] = ["zone"]) {
  const state = defaultState();
  state.settings.cardTypes = types;
  state.unlocked["gtr6-std"].name2pos = unlockOrder(GUITAR_6_STD).map((_, i) => i); // every zone free
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage("learn")(root, app);
  return { root, app };
}
const hit = (root: HTMLElement, s: number, f: number) =>
  root.querySelectorAll("[data-board] rect.hit")[s * 13 + f].dispatchEvent(new Event("mousedown"));
/** The asked note and zone, read from the question. */
function question(root: HTMLElement) {
  const zoneText = root.querySelector("[data-stage] .sub")!.textContent!;
  const [from, to] = zoneText.match(/\d+/g)!.map(Number);
  const note = root.querySelector("[data-stage] .big")!.textContent!;
  const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  const flats = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
  const pc = Math.max(names.indexOf(note), flats.indexOf(note));
  const spots: [number, number][] = [];
  for (let s = 0; s < 6; s++) for (let f = from; f <= to; f++) if (pitchClass(GUITAR_6_STD, s, f) === pc) spots.push([s, f]);
  return { from, to, pc, spots };
}

describe("zone questions", () => {
  it("asks for a note in a zone, shades the zone and finishes once all spots are found", () => {
    const { root, app } = mount();
    key(" ");
    expect(root.querySelector("[data-board] .zone-band")).not.toBeNull();
    const q = question(root);
    const [last, ...rest] = [...q.spots].reverse();
    for (const [s, f] of rest) hit(root, s, f);
    expect(Object.keys(app.state.cards)).toHaveLength(0); // not done yet
    expect(root.querySelectorAll("[data-board] circle.mark.correct")).toHaveLength(rest.length);
    hit(root, last[0], last[1]);
    const recorded = Object.values(app.state.cards).flatMap((c) => c.attempts);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].correct).toBe(true);
    expect(root.querySelector<HTMLElement>("[data-next]")!.hidden).toBe(false);
  });
  it("a wrong note in the zone marks red and makes the attempt wrong; clicks outside are ignored", () => {
    const { root, app } = mount();
    key(" ");
    const q = question(root);
    const outside = q.to < 12 ? q.to + 1 : q.from - 1;
    hit(root, 0, outside);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong")).toHaveLength(0);
    let wrong: [number, number] | undefined;
    for (let s = 0; s < 6 && !wrong; s++)
      for (let f = q.from; f <= q.to; f++) if (pitchClass(GUITAR_6_STD, s, f) !== q.pc) { wrong = [s, f]; break; }
    hit(root, wrong![0], wrong![1]);
    expect(root.querySelectorAll("[data-board] circle.mark.wrong")).toHaveLength(1);
    for (const [s, f] of q.spots) hit(root, s, f);
    expect(Object.values(app.state.cards).flatMap((c) => c.attempts)[0].correct).toBe(false);
  });
  it("the evaluation reports zones", () => {
    const { root } = mount();
    key(" ");
    for (const [s, f] of question(root).spots) hit(root, s, f);
    expect(root.querySelector("[data-eval]")!.textContent).toContain("Zonen: 60 / 60 frei");
  });
  it("the card-type picker shows the selection and keeps at least one type", () => {
    const { root, app } = mount(["pos2name"]);
    const picker = root.querySelector<HTMLElement>("[data-types]")!;
    expect(picker.querySelector("button")!.textContent).toContain("Bild → Name");
    const only = picker.querySelector<HTMLInputElement>("input[value='pos2name']")!;
    expect(only.disabled).toBe(true);
    const zone = picker.querySelector<HTMLInputElement>("input[value='zone']")!;
    zone.checked = true;
    zone.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.cardTypes).toEqual(["pos2name", "zone"]);
    expect(picker.querySelector("button")!.textContent).toContain("Zone");
    expect(only.disabled).toBe(false);
  });
});
