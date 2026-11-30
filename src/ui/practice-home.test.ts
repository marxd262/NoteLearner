// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { homePage } from "./home";

afterEach(() => vi.useRealTimers());

describe("home practice time", () => {
  it("shows today, week, 7 day bars and the weekly split per tool", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T12:00:00"));
    const state = defaultState();
    const at = (d: string) => new Date(d).getTime();
    state.practice.log.push(
      { start: at("2026-12-03T09:00:00"), end: at("2026-12-03T09:24:00"), tool: "karten" },
      { start: at("2026-12-02T18:00:00"), end: at("2026-12-02T18:40:00"), tool: "drill" },
      { start: at("2026-11-20T18:00:00"), end: at("2026-11-20T19:00:00"), tool: "drill" }, // older than 7 days
    );
    const root = document.createElement("div");
    homePage(root, { state, save: vi.fn(() => true) });
    const sec = root.querySelector<HTMLElement>("[data-practice]")!;
    expect(sec.textContent).toContain("Übungszeit");
    expect(sec.querySelector("[data-p-today]")!.textContent).toBe("24 min");
    expect(sec.querySelector("[data-p-week]")!.textContent).toBe("1 h 4 min");
    expect(sec.querySelectorAll("[data-day]")).toHaveLength(7);
    expect(sec.querySelector("[data-p-split]")!.textContent).toContain("Drill 40 min");
    expect(sec.querySelector("[data-p-split]")!.textContent).toContain("Karten 24 min");
  });
});
