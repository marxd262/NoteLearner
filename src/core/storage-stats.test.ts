import { describe, expect, it } from "vitest";
import { daysLeft, storageBreakdown } from "./storage-stats";
import { defaultState, serialize } from "./store";

const DAY = 86_400_000;

function withHistory(perDay: number, days: number, now: number) {
  const st = defaultState();
  const attempts = [];
  for (let d = 0; d < days; d++)
    for (let i = 0; i < perDay; i++) attempts.push({ ts: now - d * DAY - i * 1000, ms: 1234, correct: true });
  st.cards["gtr6-std:pos2name:0:0"] = { attempts, total: attempts.length, wrong: 0, firstSeen: 0 };
  st.practice.log.push({ start: now - DAY, end: now - DAY + 600_000, tool: "karten" });
  return st;
}

describe("storageBreakdown", () => {
  it("splits the serialized size into cards, practice and the rest", () => {
    const now = 1_800_000_000_000;
    const st = withHistory(10, 3, now);
    const b = storageBreakdown(st);
    expect(b.total).toBe(serialize(st).length);
    expect(b.cards + b.practice + b.rest).toBe(b.total);
    expect(b.cards).toBeGreaterThan(30 * 15);
    expect(b.practice).toBeGreaterThan(10);
  });
});

describe("daysLeft", () => {
  it("extrapolates from the attempts of the last 30 days", () => {
    const now = 1_800_000_000_000;
    const st = withHistory(600, 30, now);
    const left = daysLeft(st, now, 5_000_000)!;
    // ~600 attempts/day at ~20 chars → ~12 000 chars/day
    expect(left).toBeGreaterThan(300);
    expect(left).toBeLessThan(420);
  });
  it("is null without recent activity", () => {
    expect(daysLeft(defaultState(), Date.now(), 5_000_000)).toBeNull();
  });
});
