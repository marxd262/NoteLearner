// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { GUITAR_6_STD } from "../core/instrument";
import { defaultState } from "../core/store";
import { renderFretboard } from "./fretboard";
import { homePage } from "./home";

describe("renderFretboard", () => {
  it("draws 6 strings, 13 hit cells per string and marks", () => {
    const clicks: [number, number][] = [];
    const svg = renderFretboard(GUITAR_6_STD, {
      marks: [{ string: 5, fret: 3, kind: "target" }],
      highlightString: 5,
      onFretClick: (s, f) => clicks.push([s, f]),
    });
    expect(svg.querySelectorAll("line.string")).toHaveLength(6);
    expect(svg.querySelectorAll("line.string.hl")).toHaveLength(1);
    expect(svg.querySelectorAll("rect.hit")).toHaveLength(78);
    expect(svg.querySelectorAll("circle.mark.target")).toHaveLength(1);
    svg.querySelectorAll("rect.hit")[14].dispatchEvent(new Event("mousedown"));
    expect(clicks).toEqual([[1, 1]]);
  });
  it("puts the high string on top", () => {
    const svg = renderFretboard(GUITAR_6_STD);
    const ys = [...svg.querySelectorAll("line.string")].map((l) => Number(l.getAttribute("y1")));
    expect(ys[5]).toBeLessThan(ys[0]); // string index 5 = high e
  });
});

describe("homePage", () => {
  it("renders 4 tool links and backup controls", () => {
    const root = document.createElement("div");
    homePage(root, { state: defaultState(), save: vi.fn() });
    expect([...root.querySelectorAll("a.tool")].map((a) => a.getAttribute("href"))).toEqual([
      "#/karten", "#/drill", "#/weak", "#/fortschritt",
    ]);
    expect(root.querySelector("[data-stand]")).not.toBeNull();
  });
});

describe("string labels", () => {
  it("writes the high e in lower case", () => {
    const svg = renderFretboard(GUITAR_6_STD);
    const labels = [...svg.querySelectorAll("text.string-label")].map((t) => t.textContent);
    expect(labels).toEqual(["E", "A", "D", "G", "B", "e"]); // string 6 … string 1
  });
});

describe("home shortcuts", () => {
  it("keys 1–4 open the modes, each card shows its key", () => {
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    const cleanup = homePage(root, { state: defaultState(), save: vi.fn(() => true) });
    expect([...root.querySelectorAll(".tool .kbd")].map((k) => k.textContent)).toEqual(["1", "2", "3", "4"]);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "2" }));
    expect(location.hash).toBe("#/drill");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "4" }));
    expect(location.hash).toBe("#/fortschritt");
    if (typeof cleanup === "function") cleanup();
    location.hash = "";
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }));
    expect(location.hash).toBe(""); // listener gone with the page
  });
});
