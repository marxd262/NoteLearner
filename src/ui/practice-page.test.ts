// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { practicePage, progressPage } from "./progress";

afterEach(() => vi.useRealTimers());

function seeded() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
  const st = defaultState();
  const at = (d: string) => new Date(d).getTime();
  st.practice.log.push(
    { start: at("2026-12-03T09:00:00"), end: at("2026-12-03T09:24:00"), tool: "karten" },
    { start: at("2026-12-02T18:00:00"), end: at("2026-12-02T18:40:00"), tool: "drill" },
    { start: at("2026-11-20T18:00:00"), end: at("2026-11-20T19:00:00"), tool: "drill" },
    { start: at("2026-09-01T18:00:00"), end: at("2026-09-01T18:30:00"), tool: "weak" },
  );
  return st;
}

describe("progress tabs", () => {
  it("both tabs link to each other", () => {
    const root = document.createElement("div");
    progressPage(root, { state: defaultState(), save: vi.fn(() => true) });
    const tabs = [...root.querySelectorAll<HTMLAnchorElement>("[data-tabs] a")];
    expect(tabs.map((a) => a.getAttribute("href"))).toEqual(["#/fortschritt", "#/fortschritt/zeit", "#/fortschritt/daten", "#/fortschritt/gitarre"]);
    expect(tabs[0].getAttribute("aria-current")).toBe("page");
  });
  it("practice tab: totals, 30 day chart, per tool and the full log", () => {
    const root = document.createElement("div");
    practicePage(root, { state: seeded(), save: vi.fn(() => true) });
    const stat = (k: string) => root.querySelector(`[data-stat='${k}']`)!.textContent;
    expect(stat("today")).toBe("24 min");
    expect(stat("d7")).toBe("1 h 4 min");
    expect(stat("d30")).toBe("2 h 4 min");
    expect(stat("all")).toBe("2 h 34 min");
    expect(root.querySelectorAll("[data-day]")).toHaveLength(30);
    expect(root.querySelector("[data-bytool]")!.textContent).toContain("Drill 1 h 40 min");
    expect(root.querySelectorAll("[data-entry]")).toHaveLength(4);
    expect(root.querySelector("[data-log]")!.textContent).toContain("09:00–09:24");
  });
  it("shows a note when nothing is recorded", () => {
    const root = document.createElement("div");
    practicePage(root, { state: defaultState(), save: vi.fn(() => true) });
    expect(root.textContent).toContain("Noch keine Übungszeit erfasst");
  });
});

describe("editing log entries", () => {
  it("deletes an entry after confirming and updates the totals", () => {
    const st = seeded();
    const save = vi.fn(() => true);
    const root = document.createElement("div");
    practicePage(root, { state: st, save });
    window.confirm = vi.fn(() => true); // happy-dom has no confirm()
    root.querySelector<HTMLButtonElement>("[data-entry] [data-del]")!.click();
    expect(st.practice.log).toHaveLength(3);
    expect(save).toHaveBeenCalled();
    expect(root.querySelectorAll("[data-entry]")).toHaveLength(3);
    expect(root.querySelector("[data-stat='today']")!.textContent).toBe("0 min");
  });
  it("edits start, end and tool of an entry", () => {
    const st = seeded();
    const root = document.createElement("div");
    practicePage(root, { state: st, save: vi.fn(() => true) });
    root.querySelector<HTMLButtonElement>("[data-entry] [data-edit]")!.click();
    const form = root.querySelector<HTMLElement>("[data-edit-form]")!;
    form.querySelector<HTMLInputElement>("[data-end]")!.value = "09:30";
    form.querySelector<HTMLSelectElement>("[data-tool]")!.value = "weak";
    form.querySelector<HTMLButtonElement>("[data-save]")!.click();
    const e = st.practice.log.find((i) => i.tool === "weak" && new Date(i.start).getDate() === 3)!;
    expect(e.end - e.start).toBe(30 * 60_000);
    expect(root.querySelector("[data-stat='today']")!.textContent).toBe("30 min");
  });
  it("refuses an end before the start and keeps the form open", () => {
    const st = seeded();
    const root = document.createElement("div");
    practicePage(root, { state: st, save: vi.fn(() => true) });
    root.querySelector<HTMLButtonElement>("[data-entry] [data-edit]")!.click();
    const form = root.querySelector<HTMLElement>("[data-edit-form]")!;
    form.querySelector<HTMLInputElement>("[data-end]")!.value = "08:00";
    form.querySelector<HTMLButtonElement>("[data-save]")!.click();
    expect(root.querySelector("[data-edit-form]")).not.toBeNull();
    expect(root.querySelector("[data-edit-error]")!.textContent).not.toBe("");
    expect(st.practice.log[0].end - st.practice.log[0].start).toBe(24 * 60_000);
  });
});
