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
});
