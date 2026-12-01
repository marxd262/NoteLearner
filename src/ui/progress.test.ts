// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { progressPage } from "./progress";

describe("progressPage", () => {
  it("shows three heatmaps and the unlock list with statuses", () => {
    const state = defaultState();
    for (let i = 0; i < 3; i++)
      (state.cards["gtr6-std:pos2name:0:0"] ??= { attempts: [], total: 0, wrong: 0, firstSeen: 0 }).attempts.push({ ts: 0, ms: 500, correct: true });
    const root = document.createElement("div");
    progressPage(root, { state, save: vi.fn() });
    expect(root.querySelectorAll("svg.fretboard")).toHaveLength(3);
    const rows = root.querySelectorAll("[data-order] tbody tr");
    expect(rows).toHaveLength(78);
    expect(rows[0].querySelectorAll(".st-done")).toHaveLength(1);  // pos2name seated
    expect(rows[1].querySelectorAll(".st-cur")).toHaveLength(2);   // unlocked, not seated
    expect(rows[12].querySelectorAll(".st-next")).toHaveLength(2); // locked
    // locked positions are grey heat marks, 78 marks per board
    expect(root.querySelectorAll("svg.fretboard")[0].querySelectorAll("circle.mark.heat")).toHaveLength(78);
  });
  it("the text→name heatmap has its own colours", () => {
    const state = defaultState();
    for (let i = 0; i < 3; i++)
      (state.cards["gtr6-std:text2name:0:0"] ??= { attempts: [], total: 0, wrong: 0, firstSeen: 0 }).attempts.push({ ts: 0, ms: 500, correct: true });
    const root = document.createElement("div");
    progressPage(root, { state, save: vi.fn() });
    expect(root.querySelectorAll("h2")[1].textContent).toMatch(/^Text → Name · /);
    const first = (board: number) => root.querySelectorAll("svg.fretboard")[board].querySelector("circle.mark.heat")!.outerHTML;
    expect(first(1)).not.toBe(first(0)); // text→name seated there, position→name never answered
  });

  it("a row for Alle Stellen with 12 cells", () => {
    const state = defaultState();
    const root = document.createElement("div");
    progressPage(root, { state, save: vi.fn() });
    const heads = [...root.querySelectorAll("h2")].map((h) => h.textContent);
    expect(heads).toContain("Alle Stellen · 0 / 12 frei");
    const cells = root.querySelectorAll<HTMLElement>("[data-allnote-card]");
    expect(cells).toHaveLength(12);
    expect(cells[0].style.background).toBe(cells[1].style.background); // all locked alike
  });

  it("an answered Alle Stellen card colours its cell", () => {
    const state = defaultState();
    state.unlocked["gtr6-std"].name2pos = [...Array(78).keys()];
    for (let i = 0; i < 3; i++)
      (state.cards["gtr6-std:allnote:4"] ??= { attempts: [], total: 0, wrong: 0, firstSeen: 0 }).attempts.push({ ts: 0, ms: 9000, correct: true });
    const root = document.createElement("div");
    progressPage(root, { state, save: vi.fn() });
    expect([...root.querySelectorAll("h2")].map((h) => h.textContent)).toContain("Alle Stellen · 12 / 12 frei");
    const e = root.querySelector<HTMLElement>("[data-allnote-card=\"gtr6-std:allnote:4\"]")!;
    const c = root.querySelector<HTMLElement>("[data-allnote-card=\"gtr6-std:allnote:0\"]")!;
    expect(e.style.background).not.toBe(c.style.background); // answered vs never answered
  });
});
