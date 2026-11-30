import { describe, expect, it } from "vitest";
import { parseKey } from "./input";

const k = (key: string, shiftKey = false, repeat = false) => ({ key, shiftKey, repeat });
const z = { pending: 0 as const };

describe("parseKey", () => {
  it("answers naturals immediately, ignoring case", () => {
    expect(parseKey(z, k("c")).answer).toEqual({ pc: 0, label: "C" });
    expect(parseKey(z, k("C")).answer).toEqual({ pc: 0, label: "C" });
  });
  it("treats Shift+letter as sharp", () => {
    expect(parseKey(z, k("C", true)).answer).toEqual({ pc: 1, label: "C♯" });
  });
  it("supports # and - prefixes", () => {
    const sharp = parseKey(z, k("#"));
    expect(sharp).toMatchObject({ handled: true, state: { pending: 1 } });
    expect(parseKey(sharp.state, k("f")).answer).toEqual({ pc: 6, label: "F♯" });
    const flat = parseKey(z, k("-")).state;
    expect(parseKey(flat, k("d")).answer).toEqual({ pc: 1, label: "D♭" });
    expect(parseKey(flat, k("b")).answer).toEqual({ pc: 10, label: "B♭" });
  });
  it("marks E♯ as invalid", () => {
    expect(parseKey({ pending: 1 }, k("e")).answer).toEqual({ pc: null, label: "E♯" });
  });
  it("clears a pending accidental with Backspace or Escape", () => {
    expect(parseKey({ pending: -1 }, k("Backspace"))).toMatchObject({ handled: true, state: { pending: 0 } });
    expect(parseKey({ pending: -1 }, k("Escape"))).toMatchObject({ handled: true, state: { pending: 0 } });
    expect(parseKey(z, k("Escape")).handled).toBe(false);
  });
  it("swallows key repeat and ignores unrelated keys", () => {
    const rep = parseKey(z, k("c", false, true));
    expect(rep.handled).toBe(true);
    expect(rep.answer).toBeUndefined();
    expect(parseKey(z, k("x")).handled).toBe(false);
  });
});

describe("parseKey with German naming", () => {
  const k = (key: string, shiftKey = false) => ({ key, shiftKey, repeat: false });
  const z = { pending: 0 as const };
  it("h is B natural, b is B flat", () => {
    expect(parseKey(z, k("h"), "de").answer).toEqual({ pc: 11, label: "H" });
    expect(parseKey(z, k("b"), "de").answer).toEqual({ pc: 10, label: "B" });
  });
  it("flat prefix on h gives B; accidentals on b are invalid", () => {
    expect(parseKey({ pending: -1 }, k("h"), "de").answer).toEqual({ pc: 10, label: "B" });
    expect(parseKey({ pending: 1 }, k("b"), "de").answer?.pc).toBeNull();
    expect(parseKey(z, k("B", true), "de").answer?.pc).toBeNull();
    expect(parseKey({ pending: 1 }, k("h"), "de").answer?.pc).toBeNull();
  });
  it("other letters as before", () => {
    expect(parseKey(z, k("F", true), "de").answer).toEqual({ pc: 6, label: "F♯" });
  });
});

describe("parseKey with solfège", () => {
  const k = (key: string) => ({ key, shiftKey: false, repeat: false });
  const z = { pending: 0 as const };
  it("digits 1–7 are Do … Si", () => {
    expect(parseKey(z, k("1"), "solfege").answer).toEqual({ pc: 0, label: "Do" });
    expect(parseKey(z, k("5"), "solfege").answer).toEqual({ pc: 7, label: "Sol" });
    expect(parseKey(z, k("7"), "solfege").answer).toEqual({ pc: 11, label: "Si" });
  });
  it("prefixes work; invalid spellings and letters are rejected", () => {
    expect(parseKey({ pending: 1 }, k("4"), "solfege").answer).toEqual({ pc: 6, label: "Fa♯" });
    expect(parseKey({ pending: -1 }, k("7"), "solfege").answer).toEqual({ pc: 10, label: "Si♭" });
    expect(parseKey({ pending: 1 }, k("3"), "solfege").answer?.pc).toBeNull();
    expect(parseKey(z, k("c"), "solfege").handled).toBe(false);
    expect(parseKey(z, k("8"), "solfege").handled).toBe(false);
  });
});
