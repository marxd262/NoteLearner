// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { homePage } from "./home";

describe("mode cards show a piece of the product", () => {
  it("cards strip, drill steps, weakest notes and today's time, all as equal pieces", () => {
    const st = defaultState();
    st.settings.drill.step = 3;
    st.cards["gtr6-std:pos2name:1:0"] = { attempts: [{ ts: 0, ms: 9000, correct: false }], total: 1, wrong: 1, firstSeen: 0 };
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    homePage(root, { state: st, save: vi.fn(() => true) });
    const pieces = root.querySelectorAll(".tool .tool-piece");
    expect(pieces).toHaveLength(4);
    const strip = root.querySelector(".mode-karten .piece-strip")!;
    expect(strip.querySelectorAll("span")).toHaveLength(78);
    expect(strip.getAttribute("aria-label")).toContain("frei");
    const steps = [...root.querySelectorAll(".mode-drill .piece-steps span")];
    expect(steps.map((s) => s.textContent)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(steps[2].classList.contains("on")).toBe(true);
    const chips = [...root.querySelectorAll(".mode-weak .piece-chips .chip")].map((c) => c.textContent);
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.length).toBeLessThanOrEqual(4);
    expect(chips[0]).toBe("A · 5"); // the only card with a (slow, wrong) attempt
    expect(root.querySelector(".mode-fortschritt .tool-piece")!.textContent).toContain("geübt");
    expect(root.querySelector(".tool-meta")).toBeNull();
  });
  it("weak chips count text→name cards", () => {
    const st = defaultState();
    st.settings.cardTypes = ["text2name"];
    st.cards["gtr6-std:text2name:1:0"] = { attempts: [{ ts: 0, ms: 9000, correct: false }], total: 1, wrong: 1, firstSeen: 0 };
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    homePage(root, { state: st, save: vi.fn(() => true) });
    const chips = [...root.querySelectorAll(".mode-weak .piece-chips .chip")].map((c) => c.textContent);
    expect(chips[0]).toBe("A · 5");
  });
  it("weak chips show 0–12 for Alle Stellen", () => {
    const st = defaultState();
    st.settings.cardTypes = ["allnote"];
    st.unlocked["gtr6-std"].name2pos = [...Array(78).keys()];
    st.cards["gtr6-std:allnote:9"] = { attempts: [{ ts: 0, ms: 90000, correct: false }], total: 1, wrong: 1, firstSeen: 0 };
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    homePage(root, { state: st, save: vi.fn(() => true) });
    expect([...root.querySelectorAll(".mode-weak .piece-chips .chip")].map((c) => c.textContent)[0]).toBe("A · 0–12");
  });
  it("weak spot chips never repeat: fret 0/12 and both directions of one note share a chip", () => {
    const root = document.createElement("div");
    homePage(root, { state: defaultState(), save: vi.fn(() => true) }); // fresh: open E is free as 0, 12 and name → position
    const chips = [...root.querySelectorAll(".mode-weak .piece-chips .chip")].map((c) => c.textContent);
    expect(chips.length).toBeGreaterThan(1);
    expect(new Set(chips).size).toBe(chips.length);
  });
});
