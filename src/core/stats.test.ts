import { describe, expect, it } from "vitest";
import {
  type CardStats, cardTimeMs, confidence, daysSinceSeen, isSeated, recentErrors, recordAttempt,
} from "./stats";

const a = (ms: number, correct = true, ts = 0) => ({ ts, ms, correct });
const many = (msList: number[]) => msList.reduce<CardStats | undefined>((s, ms) => recordAttempt(s, a(ms)), undefined);

describe("stats", () => {
  it("records totals and firstSeen", () => {
    expect(recordAttempt(undefined, a(1000, true, 5))).toMatchObject({ total: 1, wrong: 0, firstSeen: 5 });
  });
  it("averages with EMA alpha 0.3", () => {
    expect(cardTimeMs(many([1000, 2000]), 3000)).toBeCloseTo(1300);
  });
  it("counts a wrong answer as max(ms, 2*target)", () => {
    const w = recordAttempt(undefined, a(500, false));
    expect(cardTimeMs(w, 3000)).toBe(6000);
    expect(confidence(w, 3000)).toBeCloseTo(0.5);
    expect(confidence(undefined, 3000)).toBe(0);
  });
  it("is seated only with confidence >= 1 and at least 3 attempts", () => {
    expect(isSeated(many([1000, 1000]), 3000)).toBe(false);
    expect(isSeated(many([1000, 1000, 1000]), 3000)).toBe(true);
    expect(isSeated(many([1000, 1000, 1000]), 900)).toBe(false);
  });
  it("keeps all attempts", () => {
    const m = many(Array(25).fill(1000))!;
    expect(m.attempts).toHaveLength(25);
    expect(m.total).toBe(25);
  });
  it("drops attempts over 60 s", () => {
    const f = many([1000, 1000, 1000]);
    expect(recordAttempt(f, a(60_001))).toBe(f);
  });
  it("counts errors among the last 5 and days since seen", () => {
    const f = many([1000, 1000, 1000]);
    expect(recentErrors(recordAttempt(recordAttempt(f, a(1, false)), a(1, false)))).toBe(2);
    expect(daysSinceSeen(recordAttempt(undefined, a(1, true, 0)), 3 * 86_400_000)).toBeCloseTo(3);
    expect(daysSinceSeen(undefined, 99)).toBe(0);
  });
});
