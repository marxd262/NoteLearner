import { describe, expect, it } from "vitest";
import { buildCards, CARD_KINDS, START_COUNT, targetFor, unlockOrder } from "./cards";
import { GUITAR_6_STD, isNatural, pitchClass } from "./instrument";

describe("buildCards", () => {
  it("builds 78 pos2name and 72 name2pos cards for 6 strings", () => {
    const cards = buildCards(GUITAR_6_STD);
    expect(cards.filter((c) => c.dir === "pos2name")).toHaveLength(78);
    expect(cards.filter((c) => c.dir === "name2pos")).toHaveLength(72);
  });
  it("scales to a 7-string instrument", () => {
    const seven = { ...GUITAR_6_STD, id: "x", strings: [35, ...GUITAR_6_STD.strings] };
    expect(buildCards(seven).filter((c) => c.dir === "pos2name" || c.dir === "name2pos")).toHaveLength(91 + 84);
    expect(buildCards(seven).filter((c) => c.dir === "text2name")).toHaveLength(91);
    expect(buildCards(seven).filter((c) => c.dir === "zone")).toHaveLength(60);
  });
  it("accepts fret 0 and 12 for the open-string pitch class", () => {
    const cards = buildCards(GUITAR_6_STD);
    expect(cards.find((c) => c.id === "gtr6-std:name2pos:0:4")).toMatchObject({ frets: [0, 12] });
  });
});

describe("unlockOrder", () => {
  const order = unlockOrder(GUITAR_6_STD);
  it("covers every position exactly once, deterministically", () => {
    expect(order).toHaveLength(78);
    expect(new Set(order.map((p) => `${p.string}:${p.fret}`)).size).toBe(78);
    expect(unlockOrder(GUITAR_6_STD)).toEqual(order);
    expect(START_COUNT(GUITAR_6_STD)).toBe(12);
  });
  it("starts with frets 0/12, then 5, then 7", () => {
    expect(order.slice(0, 12).every((p) => p.fret === 0 || p.fret === 12)).toBe(true);
    expect(order.slice(12, 18).every((p) => p.fret === 5)).toBe(true);
    expect(order.slice(18, 24).every((p) => p.fret === 7)).toBe(true);
  });
  it("puts naturals before accidentals in the rest", () => {
    const rest = order.slice(24).map((p) => isNatural(pitchClass(GUITAR_6_STD, p.string, p.fret)));
    const firstAcc = rest.indexOf(false);
    expect(firstAcc).toBeGreaterThan(-1);
    expect(rest.slice(firstAcc).every((n) => !n)).toBe(true);
  });
  it("never repeats a string back to back after the start set", () => {
    for (let i = 13; i < order.length; i++) expect(order[i].string).not.toBe(order[i - 1].string);
  });
});

describe("text2name", () => {
  it("one card per position with the target of position→name", () => {
    const cards = buildCards(GUITAR_6_STD);
    const text = cards.filter((c) => c.dir === "text2name");
    const pos = cards.filter((c) => c.dir === "pos2name");
    expect(text.map((c) => c.dir === "text2name" && [c.string, c.fret, c.pc])).toEqual(pos.map((c) => c.dir === "pos2name" && [c.string, c.fret, c.pc]));
    expect(text.every((c) => c.id.startsWith("gtr6-std:text2name:"))).toBe(true);
    expect(targetFor(text[0], { pos2name: 2500, name2pos: 3000 })).toBe(2500);
    expect(CARD_KINDS).toEqual(["pos2name", "text2name", "name2pos", "zone", "allnote"]);
  });
});

describe("allnote", () => {
  it("12 cards over frets 0–12 with every place of the note", () => {
    const all = buildCards(GUITAR_6_STD).filter((c) => c.dir === "allnote");
    expect(all).toHaveLength(12);
    for (const c of all) {
      if (c.dir !== "allnote") continue;
      expect(c.id).toBe(`gtr6-std:allnote:${c.pc}`);
      const want: string[] = [];
      for (let s = 0; s < 6; s++) for (let f = 0; f <= 12; f++) if (pitchClass(GUITAR_6_STD, s, f) === c.pc) want.push(`${s}:${f}`);
      expect(c.positions.map((p) => `${p.string}:${p.fret}`).sort()).toEqual(want.sort());
      expect([c.from, c.to]).toEqual([0, 12]);
      expect(targetFor(c, { pos2name: 2000, name2pos: 3000 })).toBe(3000 * want.length);
    }
    expect(CARD_KINDS.at(-1)).toBe("allnote");
  });
});
