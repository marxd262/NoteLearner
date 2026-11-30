import { describe, expect, it } from "vitest";
import { buildCards, type Card, cardGroup } from "./cards";
import { GUITAR_6_STD } from "./instrument";
import { cardWeight, gapFor, Selector, weakPool } from "./select";
import { type CardStats, recordAttempt } from "./stats";
import { seededRng } from "./testutil";
import { initialUnlocked, unlockedCardIds } from "./unlock";

const all = buildCards(GUITAR_6_STD);
const ids = unlockedCardIds(GUITAR_6_STD, "pos2name", initialUnlocked(GUITAR_6_STD).pos2name);
const cards = all.filter((c) => ids.has(c.id)); // 12 cards, 6 groups
const byId = (id: string) => cards.find((x) => x.id === id);

describe("cardWeight", () => {
  it("caps unseen cards at 5", () => expect(cardWeight(undefined, 3000, 0)).toBe(5));
  const three = [0, 1, 2].reduce<CardStats | undefined>((s) => recordAttempt(s, { ts: 0, ms: 3000, correct: true }), undefined);
  it("is 1 for a seated card seen today", () => expect(cardWeight(three, 3000, 0)).toBeCloseTo(1));
  it("triples after two weeks unseen", () => expect(cardWeight(three, 3000, 14 * 86_400_000)).toBeCloseTo(3));
});

describe("Selector", () => {
  it("never shows a group twice within 4 cards", () => {
    const sel = new Selector(seededRng(1));
    const shown: string[] = [];
    for (let i = 0; i < 200; i++) {
      const c = sel.next(cards, () => 1, byId);
      shown.push(cardGroup(c));
      sel.report(c, true, gapFor(cards));
    }
    for (let i = 1; i < shown.length; i++)
      for (let k = 1; k <= 4 && i - k >= 0; k++) expect(shown[i]).not.toBe(shown[i - k]);
  });
  it("repeats a wrong card after exactly gap other cards", () => {
    const s2 = new Selector(seededRng(2));
    const first = s2.next(cards, () => 1, byId);
    s2.report(first, false, 4);
    for (let i = 0; i < 4; i++) {
      const c = s2.next(cards, () => 1, byId);
      expect(c.id).not.toBe(first.id);
      s2.report(c, true, 4);
    }
    expect(s2.next(cards, () => 1, byId).id).toBe(first.id);
  });
  it("returns a forced repeat even if it left the pool", () => {
    const s3 = new Selector(seededRng(3));
    const first = s3.next(cards, () => 1, byId);
    s3.report(first, false, 1);
    const other = s3.next(cards, () => 1, byId);
    s3.report(other, true, 1);
    const pool = cards.filter((c) => c.id !== first.id);
    expect(s3.next(pool, () => 1, byId).id).toBe(first.id);
  });
});

describe("pools", () => {
  it("shrinks the gap for small pools", () => {
    const threeGroups = cards.filter((c) => c.dir === "pos2name" && c.fret === 0).slice(0, 3);
    expect(gapFor(threeGroups)).toBe(2);
    expect(gapFor(cards)).toBe(4);
  });
  it("picks the n weakest, ascending", () => {
    const fret = (c: Card) => (c.dir === "pos2name" ? c.fret : 0);
    expect(weakPool(cards, 5, fret).map(fret)).toEqual([0, 0, 0, 0, 0]);
  });
});
