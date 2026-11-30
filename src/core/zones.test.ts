import { describe, expect, it } from "vitest";
import { buildCards, type Card, cardGroup, targetFor, unlockOrder, ZONES } from "./cards";
import { GUITAR_6_STD, pitchClass } from "./instrument";
import { initialUnlocked, unlockedZoneIds } from "./unlock";

const inst = GUITAR_6_STD;
const zoneCards = () => buildCards(inst).filter((c): c is Extract<Card, { dir: "zone" }> => c.dir === "zone");

describe("zone cards", () => {
  it("12 notes × 5 zones, each with every position of its note inside the zone", () => {
    expect(ZONES).toEqual([[0, 3], [3, 6], [5, 8], [7, 10], [9, 12]]);
    const z = zoneCards();
    expect(z).toHaveLength(60);
    const b36 = z.find((c) => c.id === "gtr6-std:zone:1:11")!;
    expect(b36.positions.every((p) => p.fret >= 3 && p.fret <= 6 && pitchClass(inst, p.string, p.fret) === 11)).toBe(true);
    // B in frets 3–6: A string fret… none; G string fret 4; E strings none; D string… let the data speak:
    const expected = [];
    for (let s = 0; s < 6; s++) for (let f = 3; f <= 6; f++) if (pitchClass(inst, s, f) === 11) expected.push({ string: s, fret: f });
    expect(b36.positions).toEqual(expected);
    expect(z.every((c) => c.positions.length >= 1)).toBe(true);
    expect(cardGroup(b36)).toBe("zone:1:11");
  });
  it("target is the name→position target per position", () => {
    const b36 = zoneCards().find((c) => c.id === "gtr6-std:zone:1:11")!;
    expect(targetFor(b36, { pos2name: 2000, name2pos: 3000 })).toBe(3000 * b36.positions.length);
    const pos = buildCards(inst).find((c) => c.dir === "pos2name")!;
    expect(targetFor(pos, { pos2name: 2000, name2pos: 3000 })).toBe(2000);
  });
  it("a zone is unlocked once all its positions are unlocked in name→position", () => {
    const start = initialUnlocked(inst).name2pos;
    const unlocked = unlockedZoneIds(inst, start);
    // frets 0 and 12 only: zone 0–3 cards whose positions are all open strings
    for (const id of unlocked) {
      const c = zoneCards().find((z) => z.id === id)!;
      expect(c.positions.every((p) => p.fret === 0 || p.fret === 12)).toBe(true);
    }
    const all = unlockOrder(inst).map((_, i) => i);
    expect(unlockedZoneIds(inst, all).size).toBe(60);
  });
});
