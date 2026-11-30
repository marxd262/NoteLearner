import { describe, expect, it } from "vitest";
import { buildCards, unlockOrder } from "./cards";
import { historySeries } from "./history";
import { GUITAR_6_STD } from "./instrument";
import { neededAnswers, outlook } from "./outlook";
import { type CardStats, recordAttempt } from "./stats";
import { initialUnlocked, unlockedCardIds } from "./unlock";

const at = (ms: number, correct = true) => ({ ts: 0, ms, correct });
const run = (list: { ms: number; correct: boolean; ts: number }[]) =>
  list.reduce<CardStats | undefined>((s, a) => recordAttempt(s, a), undefined);

describe("neededAnswers", () => {
  it("is null without attempts", () => expect(neededAnswers(undefined, 3000)).toBeNull());
  it("is 0 when already seated", () => expect(neededAnswers(run([at(1000), at(1000), at(1000)]), 3000)).toBe(0));
  it("counts missing attempts up to 3", () => expect(neededAnswers(run([at(2000)]), 3000)).toBe(2));
  it("is null when the pace is not below target", () => expect(neededAnswers(run([at(5000)]), 3000)).toBeNull());
  it("uses only correct times for the pace", () => expect(neededAnswers(run([at(500, false), at(1000)]), 3000)).toBe(2));
});

describe("outlook", () => {
  const inst = GUITAR_6_STD;
  const idx = initialUnlocked(inst).pos2name;
  const ids = [...unlockedCardIds(inst, "pos2name", idx)];
  const weights = ids.map((id) => ({ id, w: 1 }));
  it("start state: nothing foreseeable yet", () => {
    const o = outlook(inst, "pos2name", idx, () => undefined, 3000, weights);
    expect(o).toMatchObject({ unlocked: 12, total: 78, answers: null });
    expect(o.next).toEqual(unlockOrder(inst)[12]);
    expect(o.missing).toHaveLength(12);
    expect(o.missing.every((m) => m.needed === null)).toBe(true);
  });
  it("all seated: nothing missing", () => {
    const seated = run([at(1000), at(1000), at(1000)]);
    const o = outlook(inst, "pos2name", idx, () => seated, 3000, weights);
    expect(o.missing).toEqual([]);
    expect(o.answers).toBe(0);
  });
  it("estimates via the share of missing cards in the pool weight", () => {
    const one = run([at(2000)]); // needs 2
    const seated = run([at(1000), at(1000), at(1000)]);
    const o = outlook(inst, "pos2name", idx, (id) => (id === ids[0] ? one : seated), 3000, weights);
    expect(o.missing.map((m) => m.needed)).toEqual([2]);
    expect(o.answers).toBe(24); // 2 / (1/12)
  });
  it("counts name2pos cards", () => {
    expect(outlook(inst, "name2pos", idx, () => undefined, 3000, []).total).toBe(
      buildCards(inst).filter((c) => c.dir === "name2pos").length,
    );
  });
});

describe("historySeries", () => {
  it("returns confidence after each attempt", () => {
    const h = historySeries(run([at(1000), at(6000, false)]), 3000);
    expect(h).toHaveLength(2);
    expect(h[0].conf).toBeCloseTo(3);
    expect(h[1].conf).toBeCloseTo(1.2);
    expect(h[1].correct).toBe(false);
  });
  it("is empty without stats", () => expect(historySeries(undefined, 3000)).toEqual([]));
});
