// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tool } from "../core/practice";
import { defaultState } from "../core/store";
import { mountTracker } from "./tracker";

let tool: Tool = "karten";
let tracker: ReturnType<typeof mountTracker>;
let app: { state: ReturnType<typeof defaultState>; save: () => boolean };

const bar = () => document.querySelector<HTMLElement>(".tracker")!;
const click = (sel: string) => bar().querySelector<HTMLElement>(sel)!.click();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T10:00:00"));
  tool = "karten";
  document.body.replaceChildren();
  app = { state: defaultState(), save: vi.fn(() => true) };
  tracker = mountTracker(app, () => tool);
});
afterEach(() => {
  tracker.destroy();
  vi.useRealTimers();
});

describe("practice bar", () => {
  it("shows today and runs the stopwatch", () => {
    expect(bar().textContent).toContain("Heute");
    click("[data-sw-toggle]");
    vi.advanceTimersByTime(125_000);
    expect(bar().querySelector("[data-sw]")!.textContent).toBe("02:05");
    click("[data-sw-toggle]");
    expect(app.state.practice.log).toEqual([{ start: Date.now() - 125_000, end: Date.now(), tool: "karten" }]);
    expect(bar().querySelector("[data-today]")!.textContent).toBe("2 min");
  });
  it("collapses to a pill, peeks on hover and saves the state", () => {
    click("[data-collapse]");
    expect(bar().classList.contains("collapsed")).toBe(true);
    expect(app.state.settings.tracker.collapsed).toBe(true);
    bar().dispatchEvent(new MouseEvent("mouseenter"));
    expect(bar().classList.contains("peek")).toBe(true);
    bar().dispatchEvent(new MouseEvent("mouseleave"));
    expect(bar().classList.contains("peek")).toBe(false);
  });
  it("the pill shows a running timer or stopwatch instead of today", () => {
    click("[data-collapse]");
    const pill = () => bar().querySelector("[data-pill]")!.textContent;
    expect(pill()).toContain("heute");
    click("[data-sw-toggle]");
    vi.advanceTimersByTime(3000);
    expect(pill()).toBe("00:03");
    click("[data-preset='5']");
    click("[data-tm-toggle]");
    vi.advanceTimersByTime(1000);
    expect(pill()).toBe("00:04 · 04:59");
    click("[data-sw-toggle]");
    vi.advanceTimersByTime(1000);
    expect(pill()).toBe("04:58");
  });
  it("an idle tab does not write; activity or a running clock does", () => {
    const save = app.save as ReturnType<typeof vi.fn>;
    save.mockClear();
    vi.advanceTimersByTime(65_000);
    expect(save).not.toHaveBeenCalled();
    tracker.ping();
    vi.advanceTimersByTime(30_000);
    expect(save).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("while auto tracking counts, pill and bar show the running phase", () => {
    click("[data-collapse]");
    const pill = () => bar().querySelector("[data-pill]")!.textContent;
    tracker.ping();
    vi.advanceTimersByTime(10_000);
    tracker.ping();
    vi.advanceTimersByTime(5000);
    expect(pill()).toBe("00:15");
    expect(bar().querySelector("[data-auto-time]")!.textContent).toBe("00:15");
    vi.advanceTimersByTime(20_000); // idle: the phase ended at the last ping
    expect(pill()).toContain("heute");
    expect(bar().querySelector("[data-auto-time]")!.textContent).toBe("");
  });
  it("pausing or changing the tool stops auto tracking at once", () => {
    tracker.ping();
    vi.advanceTimersByTime(5000);
    tracker.pauseAuto();
    expect(bar().classList.contains("live")).toBe(false);
    expect(app.state.practice.log[0].end - app.state.practice.log[0].start).toBe(5000);
    tracker.ping();
    vi.advanceTimersByTime(3000);
    tool = "drill";
    tracker.route("karten");
    expect(bar().classList.contains("live")).toBe(false);
    expect(app.state.practice.log.at(-1)!.end - app.state.practice.log.at(-1)!.start).toBe(3000);
  });
  it("auto tracking can be switched off", () => {
    tracker.ping();
    vi.advanceTimersByTime(10_000);
    tracker.ping();
    expect(app.state.practice.log).toHaveLength(1);
    click("[data-auto]");
    expect(app.state.settings.tracker.auto).toBe(false);
    vi.advanceTimersByTime(120_000);
    tracker.ping();
    expect(app.state.practice.log).toHaveLength(1);
  });
  it("timer preset runs out, flashes once and logs its time", () => {
    click("[data-preset='5']");
    click("[data-tm-toggle]");
    vi.advanceTimersByTime(5 * 60_000 + 1000);
    expect(bar().classList.contains("flash")).toBe(true);
    expect(app.state.practice.log.reduce((n, i) => n + i.end - i.start, 0)).toBe(5 * 60_000);
    expect(bar().querySelector("[data-tm]")!.textContent).toBe("00:00");
  });
  it("splits a running stopwatch when the tool changes", () => {
    click("[data-sw-toggle]");
    vi.advanceTimersByTime(10_000);
    tool = "drill";
    tracker.route("karten");
    vi.advanceTimersByTime(5000);
    click("[data-sw-toggle]");
    expect(app.state.practice.log.map((i) => [i.tool, i.end - i.start])).toEqual([["karten", 10_000], ["drill", 5000]]);
  });
});
