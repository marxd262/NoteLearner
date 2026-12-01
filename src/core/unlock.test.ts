import { describe, expect, it } from "vitest";
import { cardIdFor, textCardId, unlockOrder } from "./cards";
import { GUITAR_6_STD } from "./instrument";
import { applyTargetChange, initialUnlocked, lockOnTargetDrop, tryUnlock, unlockedCardIds, unlockedIdsFor, unlockedZoneIds } from "./unlock";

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

describe("applyTargetChange", () => {
  const ids = [...Array(14).keys()];
  const id12 = cardIdFor(inst, "name2pos", unlockOrder(inst)[12]);
  const id13 = cardIdFor(inst, "name2pos", unlockOrder(inst)[13]);
  it("lower: locks unseated, keeps the start set, remembers what it locked", () => {
    const locked = new Set<number>();
    expect(applyTargetChange(inst, "name2pos", ids, locked, "lower", (id) => id === id12)).toEqual([...u0, 12]);
    expect([...locked]).toEqual([13]);
  });
  it("raise: gives back remembered positions that sit now", () => {
    const locked = new Set([12, 13]);
    expect(applyTargetChange(inst, "name2pos", u0, locked, "raise", (id) => id === id13)).toEqual([...u0, 13]);
    expect([...locked]).toEqual([12]);
  });
});

describe("unlockedIdsFor", () => {
  it("text2name follows the pos2name unlocks", () => {
    const order = unlockOrder(inst);
    const u = { pos2name: [0, 1, 2], name2pos: [0] };
    expect(unlockedIdsFor(inst, "text2name", u)).toEqual(new Set([0, 1, 2].map((i) => textCardId(inst, order[i]))));
    expect(unlockedIdsFor(inst, "text2name", { ...u, pos2name: [0, 1] }).size).toBe(2);
    expect(unlockedIdsFor(inst, "zone", u)).toEqual(unlockedZoneIds(inst, u.name2pos));
    expect(unlockedIdsFor(inst, "pos2name", u)).toEqual(unlockedCardIds(inst, "pos2name", u.pos2name));
  });
});

describe("allnote unlocks", () => {
  it("allnote is free only when all its places are free in name→position", () => {
    const all = [...unlockOrder(inst).keys()];
    expect(unlockedIdsFor(inst, "allnote", { pos2name: u0, name2pos: all }).size).toBe(12);
    expect(unlockedIdsFor(inst, "allnote", { pos2name: all, name2pos: u0 }).size).toBe(0);
  });
});
