import { describe, expect, it } from "vitest";
import { GUITAR_6_STD, isNatural, noteLabel, pitchClass, stringNumber } from "./instrument";

describe("instrument", () => {
  it("computes pitch classes of open strings and frets", () => {
    expect(GUITAR_6_STD.strings.map((_, s) => pitchClass(GUITAR_6_STD, s, 0))).toEqual([4, 9, 2, 7, 11, 4]);
    expect(pitchClass(GUITAR_6_STD, 0, 12)).toBe(4);
    expect(pitchClass(GUITAR_6_STD, 4, 7)).toBe(6);
  });
  it("labels notes with sharp or flat preference", () => {
    expect(noteLabel(1, "sharp")).toBe("C♯");
    expect(noteLabel(1, "flat")).toBe("D♭");
    expect(noteLabel(0, "flat")).toBe("C");
  });
  it("numbers strings from high (1) to low (6)", () => {
    expect(stringNumber(GUITAR_6_STD, 0)).toBe(6);
    expect(stringNumber(GUITAR_6_STD, 5)).toBe(1);
  });
  it("knows naturals", () => {
    expect(isNatural(6)).toBe(false);
    expect(isNatural(7)).toBe(true);
  });
});

describe("note naming systems", () => {
  it("German naming uses H and B", () => {
    expect(noteLabel(11, "sharp", "de")).toBe("H");
    expect(noteLabel(10, "flat", "de")).toBe("B");
    expect(noteLabel(10, "sharp", "de")).toBe("A♯");
    expect(noteLabel(1, "flat", "de")).toBe("D♭");
  });
  it("solfège naming", () => {
    expect(noteLabel(0, "sharp", "solfege")).toBe("Do");
    expect(noteLabel(7, "sharp", "solfege")).toBe("Sol");
    expect(noteLabel(10, "flat", "solfege")).toBe("Si♭");
    expect(noteLabel(6, "sharp", "solfege")).toBe("Fa♯");
  });
  it("defaults to English", () => expect(noteLabel(11, "sharp")).toBe("B"));
});
