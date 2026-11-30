import { describe, expect, it } from "vitest";
import { GUITAR_6_STD } from "../core/instrument";
import { centsOff, midiFromHz, nearestOpenString, positionsFor, rmsDb, yin } from "./pitch";
import { noise, tone } from "./test-signals";

const SR = 48000;

describe("yin", () => {
  it.each([[82.41, 40], [110, 45], [329.63, 64], [659.26, 76]])("finds %f Hz (midi %i) within 3 cents", (hz, midi) => {
    const r = yin(tone(hz), SR)!;
    expect(Math.round(midiFromHz(r.hz))).toBe(midi);
    expect(Math.abs(1200 * Math.log2(r.hz / hz))).toBeLessThan(3);
    expect(r.clarity).toBeGreaterThan(0.8);
  });
  it("no octave error when the 2nd harmonic is stronger than the fundamental", () => {
    expect(Math.round(midiFromHz(yin(tone(110, { harmonics: [0.3, 1, 0.5] }), SR)!.hz))).toBe(45);
  });
  it("sawtooth-like tone keeps its fundamental", () => {
    expect(Math.round(midiFromHz(yin(tone(146.83, { harmonics: [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5] }), SR)!.hz))).toBe(50);
  });
  it("silence and white noise give null", () => {
    expect(yin(new Float32Array(2048), SR)).toBeNull();
    expect(yin(noise(), SR)).toBeNull();
  });
});

describe("conversions", () => {
  it("midi and cents", () => {
    expect(midiFromHz(440)).toBe(69);
    expect(centsOff(445)).toBe(20);
    expect(centsOff(110)).toBe(0);
    expect(Math.round(midiFromHz(110))).toBe(45);
  });
  it("rmsDb", () => {
    expect(rmsDb(new Float32Array(16))).toBe(-Infinity);
    expect(rmsDb(new Float32Array(16).fill(1))).toBeCloseTo(0, 5);
    expect(rmsDb(new Float32Array(16).fill(0.1))).toBeCloseTo(-20, 5);
  });
  it("positionsFor E4 is (G,9), (B,5), (e,0); out of range is empty", () => {
    expect(positionsFor(GUITAR_6_STD, 64)).toEqual([{ string: 3, fret: 9 }, { string: 4, fret: 5 }, { string: 5, fret: 0 }]);
    expect(positionsFor(GUITAR_6_STD, 30)).toEqual([]);
  });
  it("nearestOpenString picks the lower string on a tie", () => {
    expect(nearestOpenString(GUITAR_6_STD, 45)).toBe(1);
    expect(nearestOpenString(GUITAR_6_STD, 57)).toBe(3);
    expect(nearestOpenString(GUITAR_6_STD, 30)).toBe(0);
  });
});
