import { describe, expect, it } from "vitest";
import { seededRng } from "../core/testutil";
import { cycleStrings, shuffle, stepItems } from "./sequence";

describe("cycleStrings", () => {
  const r = seededRng(3);
  it("original order per step", () => {
    // 6→1 and back to 5: the next pass starts on 6 again, so no string sounds twice in a row
    expect(cycleStrings(2, 6, "original", 0, r)).toEqual([0, 1, 2, 3, 4, 5, 4, 3, 2, 1]);
    expect(cycleStrings(4, 6, "original", 0, r)).toEqual([0, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1, 0]);
    expect(cycleStrings(5, 6, "original", 0, r)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cycleStrings(5, 6, "original", 1, r)).toEqual([5, 4, 3, 2, 1, 0]);
  });
  it("random full pass: 10 beats, all strings, no direct repeats, first != prev", () => {
    for (let t = 0; t < 200; t++) {
      const c = cycleStrings(2, 6, "random", 0, r, 3);
      expect(c).toHaveLength(10);
      expect(c[0]).not.toBe(3);
      expect(new Set(c).size).toBe(6);
      c.slice(1).forEach((s, i) => expect(s).not.toBe(c[i]));
    }
  });
  it("random halves for steps 4/5 are permutations without repeats at the seam", () => {
    for (let t = 0; t < 200; t++) {
      const c = cycleStrings(4, 6, "random", 0, r, 2);
      expect(c).toHaveLength(12);
      expect(c[0]).not.toBe(2);
      expect(new Set(c.slice(0, 6)).size).toBe(6);
      expect(new Set(c.slice(6)).size).toBe(6);
      c.slice(1).forEach((s, i) => expect(s).not.toBe(c[i]));
      const h = cycleStrings(5, 6, "random", 1, r, 4);
      expect(new Set(h).size).toBe(6);
      expect(h[0]).not.toBe(4);
    }
  });
});

describe("passes in a row (original order)", () => {
  it("joined passes never repeat a string at the seam; each pass has 1 and 6 once", () => {
    const r2 = seededRng(1);
    const run = [0, 1, 2].flatMap((i) => cycleStrings(1, 6, "original", i, r2));
    run.slice(1).forEach((s, i) => expect(s).not.toBe(run[i]));
    const pass = cycleStrings(3, 6, "original", 0, r2);
    expect(pass.filter((s) => s === 0)).toHaveLength(1);
    expect(pass.filter((s) => s === 5)).toHaveLength(1);
  });
});

describe("stepItems", () => {
  const r = seededRng(7);
  it("step 1/2: the 7 naturals shuffled", () => {
    expect(stepItems(1, r).map((i) => i.notes[0].label).sort()).toEqual(["A", "B", "C", "D", "E", "F", "G"]);
  });
  it("step 3: the 10 accidental spellings", () => {
    expect(stepItems(3, r).map((i) => i.notes[0].label).sort()).toEqual(
      ["A♭", "A♯", "B♭", "C♯", "D♭", "D♯", "E♭", "F♯", "G♭", "G♯"].sort(),
    );
  });
  it("step 4: 9 pairs of two different naturals", () => {
    const pairs = stepItems(4, r);
    expect(pairs).toHaveLength(9);
    pairs.forEach((p) => expect(p.notes[0].pc).not.toBe(p.notes[1].pc));
  });
  it("step 5: first item differs from prev", () => {
    for (let t = 0; t < 50; t++) {
      const prev = stepItems(5, r).at(-1)!;
      expect(stepItems(5, r, prev)[0].notes[0].pc).not.toBe(prev.notes[0].pc);
    }
  });
  it("shuffle keeps elements", () => {
    expect(shuffle([1, 2, 3, 4], r).sort()).toEqual([1, 2, 3, 4]);
  });
});
