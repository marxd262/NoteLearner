import { describe, expect, it } from "vitest";
import {
  clockMs, emptyPractice, IDLE_MS, pauseAuto, pauseClock, ping, resetClock, restore, setTimer, splitClocks,
  startClock, tickTimer, totalsByTool, unionMs,
} from "./practice";

const S = 1000;
const M = 60 * S;

describe("auto tracking", () => {
  it("extends a phase while pings come within 15 s in the same tool", () => {
    const p = emptyPractice();
    expect(IDLE_MS).toBe(15 * S);
    ping(p, 0, "karten");
    ping(p, 10 * S, "karten");
    ping(p, 24 * S, "karten");
    expect(p.log).toEqual([{ start: 0, end: 24 * S, tool: "karten" }]);
  });
  it("an explicit pause ends the phase right away; the next ping starts a new one", () => {
    const p = emptyPractice();
    ping(p, 0, "karten");
    ping(p, 10 * S, "karten");
    pauseAuto(p, 12 * S);
    expect(p.log).toEqual([{ start: 0, end: 12 * S, tool: "karten" }]);
    ping(p, 14 * S, "karten");
    expect(p.log).toHaveLength(2);
  });
  it("a pause long after the last ping does not add the idle time", () => {
    const p = emptyPractice();
    ping(p, 0, "karten");
    pauseAuto(p, 40 * S);
    expect(p.log[0].end).toBe(0);
  });
  it("starts a new phase after idle or on a tool change", () => {
    const p = emptyPractice();
    ping(p, 0, "karten");
    ping(p, 10 * S, "karten");
    ping(p, 10 * S + IDLE_MS + 1, "karten");
    ping(p, 200 * S, "drill");
    expect(p.log.map((i) => i.tool)).toEqual(["karten", "karten", "drill"]);
  });
});

describe("clocks", () => {
  it("stopwatch accumulates and logs on pause", () => {
    const p = emptyPractice();
    startClock(p.stopwatch, 0);
    expect(clockMs(p.stopwatch, 5 * S)).toBe(5 * S);
    pauseClock(p, "stopwatch", 5 * S, "drill");
    expect(clockMs(p.stopwatch, 99 * S)).toBe(5 * S);
    expect(p.log).toEqual([{ start: 0, end: 5 * S, tool: "drill" }]);
    resetClock(p, "stopwatch", 99 * S, "drill");
    expect(clockMs(p.stopwatch, 99 * S)).toBe(0);
  });
  it("splits running clocks on tool change so time lands at the right tool", () => {
    const p = emptyPractice();
    startClock(p.stopwatch, 0);
    splitClocks(p, 10 * S, "karten");
    splitClocks(p, 25 * S, "drill");
    expect(p.log).toEqual([
      { start: 0, end: 10 * S, tool: "karten" },
      { start: 10 * S, end: 25 * S, tool: "drill" },
    ]);
    expect(clockMs(p.stopwatch, 25 * S)).toBe(25 * S);
  });
  it("merges a split with the previous entry of the same tool", () => {
    const p = emptyPractice();
    startClock(p.stopwatch, 0);
    splitClocks(p, 30 * S, "karten");
    splitClocks(p, 60 * S, "karten");
    expect(p.log).toEqual([{ start: 0, end: 60 * S, tool: "karten" }]);
  });
  it("timer finishes exactly at its duration", () => {
    const p = emptyPractice();
    setTimer(p, 5 * M);
    startClock(p.timer, 0);
    expect(tickTimer(p, 4 * M, "karten")).toBe(false);
    expect(tickTimer(p, 5 * M + 3 * S, "karten")).toBe(true);
    expect(p.timer.since).toBeNull();
    expect(clockMs(p.timer, 9 * M)).toBe(5 * M);
    expect(unionMs(p.log)).toBe(5 * M);
    expect(tickTimer(p, 6 * M, "karten")).toBe(false);
  });
});

describe("restore after reload", () => {
  it("keeps clocks running after a short reload", () => {
    const p = emptyPractice();
    startClock(p.stopwatch, 0);
    p.lastSeen = 60 * S;
    restore(p, 90 * S);
    expect(p.stopwatch.since).not.toBeNull();
  });
  it("pauses clocks at the last save after a long absence", () => {
    const p = emptyPractice();
    startClock(p.stopwatch, 0);
    p.lastSeen = 60 * S;
    restore(p, 60 * M);
    expect(p.stopwatch.since).toBeNull();
    expect(clockMs(p.stopwatch, 60 * M)).toBe(60 * S);
  });
});

describe("totals", () => {
  it("counts overlapping auto and stopwatch time once per tool", () => {
    const log = [
      { start: 0, end: 10 * M, tool: "karten" as const },
      { start: 5 * M, end: 15 * M, tool: "karten" as const },
      { start: 20 * M, end: 25 * M, tool: "drill" as const },
    ];
    expect(totalsByTool(log, 0, 60 * M)).toEqual({ karten: 15 * M, drill: 5 * M, weak: 0, other: 0 });
  });
  it("clips to the requested range", () => {
    const log = [{ start: 0, end: 10 * M, tool: "weak" as const }];
    expect(totalsByTool(log, 4 * M, 6 * M).weak).toBe(2 * M);
  });
});

describe("editing the log", () => {
  it("removes and updates entries and closes the open auto phase", async () => {
    const { removeEntry, updateEntry } = await import("./practice");
    const p = emptyPractice();
    ping(p, 0, "karten");
    ping(p, 5 * S, "karten");
    p.log.push({ start: 60 * S, end: 90 * S, tool: "drill" });
    updateEntry(p, p.log[1], { start: 50 * S, end: 95 * S, tool: "weak" });
    expect(p.log[1]).toMatchObject({ start: 50 * S, end: 95 * S, tool: "weak" });
    removeEntry(p, p.log[0]);
    expect(p.log).toHaveLength(1);
    expect(p.autoOpen).toBeNull();
  });
  it("rejects an end before the start", async () => {
    const { updateEntry } = await import("./practice");
    const p = emptyPractice();
    p.log.push({ start: 10, end: 20, tool: "drill" });
    expect(() => updateEntry(p, p.log[0], { start: 30, end: 20, tool: "drill" })).toThrow("end must be after start");
  });
});
