import { describe, expect, it } from "vitest";
import { cardIdFor, unlockOrder } from "./cards";
import { GUITAR_6_STD } from "./instrument";
import { initialUnlocked, lockOnTargetDrop, tryUnlock, unlockedCardIds } from "./unlock";

const inst = GUITAR_6_STD;
const all = () => true;
const none = () => false;
const u0 = [...Array(12).keys()];

describe("unlock", () => {
  it("starts with the 12 start positions in both directions", () => {
    expect(initialUnlocked(inst).pos2name).toEqual(u0);
    expect(initialUnlocked(inst).name2pos).toEqual(u0);
    expect(unlockedCardIds(inst, "name2pos", u0).size).toBe(6);
  });
  it("unlocks nothing until every unlocked card is seated", () => {
    expect(tryUnlock(inst, "pos2name", u0, none)).toEqual(u0);
  });
  it("adds one position when all are seated", () => {
    expect(tryUnlock(inst, "pos2name", u0, all)).toEqual([...u0, 12]);
  });
  it("fills the first gap first", () => {
    expect(tryUnlock(inst, "pos2name", [...u0, 12, 14], all)).toEqual([...u0, 12, 13, 14]);
  });
  it("skips positions that bring no new name2pos card", () => {
    // fret 12 of string 0 is the same group as fret 0 → must continue to a new card
    const without6 = u0.filter((i) => i !== 6);
    const next = tryUnlock(inst, "name2pos", without6, all);
    expect(next).toEqual([...u0, 12]);
  });
});

describe("lockOnTargetDrop", () => {
  const ids = [...Array(16).keys()];
  it("locks only cards that are not seated at the new target", () => {
    const bad = cardIdFor(inst, "pos2name", unlockOrder(inst)[13]);
    expect(lockOnTargetDrop(inst, "pos2name", ids, (id) => id !== bad)).toEqual(ids.filter((i) => i !== 13));
  });
  it("never locks the start set", () => {
    expect(lockOnTargetDrop(inst, "pos2name", ids, none)).toEqual(u0);
    expect(lockOnTargetDrop(inst, "name2pos", ids, none)).toEqual(u0);
  });
  it("keeps everything when all are seated", () => {
    expect(lockOnTargetDrop(inst, "pos2name", ids, all)).toEqual(ids);
  });
});
