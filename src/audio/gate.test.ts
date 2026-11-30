import { describe, expect, it } from "vitest";
import { type AppState, defaultState, normalizeState } from "../core/store";
import { NoteTracker } from "./note-tracker";
import { tone } from "./test-signals";

const quiet = new Float32Array(2048);
const at = (gain: number) => tone(110).map((v) => v * gain); // tone(110) is −3 dBFS; ×0.02 ≈ −37, ×0.05 ≈ −29, ×0.125 ≈ −21

describe("gate in the NoteTracker", () => {
  it("below the gate there is no note", () => {
    const nt = new NoteTracker(48000, -30);
    nt.frame(quiet, 0);
    const f = nt.frame(at(0.02), 16);
    expect(f.hz).toBeNull();
    expect(f.stable).toBeNull();
  });

  it("rising over the gate is a pluck without a 12 dB jump", () => {
    const nt = new NoteTracker(48000, -30);
    nt.frame(quiet, 0);
    nt.frame(at(0.02), 16); // under the gate
    nt.frame(at(0.05), 32); // only 8 dB more, but over the gate
    nt.frame(at(0.05), 48);
    expect(nt.frame(at(0.05), 64).detectionMs).toBe(32);
  });

  it("staying over the gate needs a 12 dB jump", () => {
    const nt = new NoteTracker(48000, -40);
    nt.frame(quiet, 0);
    for (let t = 16; t <= 64; t += 16) nt.frame(at(0.05), t); // stable, its pluck already reported
    const later = [80, 96, 112, 128].map((t) => nt.frame(at(0.125), t).detectionMs); // +8 dB only
    expect(later).toEqual([null, null, null, null]);
  });

  it("lowering the gate under a ringing note is no pluck", () => {
    const nt = new NoteTracker(48000, -20);
    nt.frame(quiet, 0);
    for (let t = 16; t <= 64; t += 16) nt.frame(at(0.05), t); // −29 dB, under −20
    nt.setGate(-40);
    expect(nt.gateDb).toBe(-40);
    expect([80, 96, 112, 128].map((t) => nt.frame(at(0.05), t).detectionMs)).toEqual([null, null, null, null]);
  });
});

describe("settings.input.gateDb", () => {
  it("defaults to -50 and is normalised to -80…-10 as a whole number", () => {
    expect(defaultState().settings.input.gateDb).toBe(-50);
    const raw = JSON.parse(JSON.stringify(defaultState()));
    raw.settings.input.gateDb = 5;
    expect((normalizeState(raw) as AppState).settings.input.gateDb).toBe(-10);
    raw.settings.input.gateDb = "x";
    expect((normalizeState(raw) as AppState).settings.input.gateDb).toBe(-50);
    raw.settings.input.gateDb = -42.6;
    expect((normalizeState(raw) as AppState).settings.input.gateDb).toBe(-43);
    delete raw.settings.input.gateDb;
    expect((normalizeState(raw) as AppState).settings.input.gateDb).toBe(-50);
  });
});

/** A buffer whose last `p` share is the new signal and the rest the old one: how an analyser window fills after a pluck. */
const mixed = (oldBuf: Float32Array, newBuf: Float32Array, p: number) =>
  oldBuf.map((v, i) => (i >= oldBuf.length * (1 - p) ? newBuf[i] : v));

describe("review fixes: plucks over ringing strings and near the gate", () => {
  it("a new pluck over a ringing string is found although the analyser window fills over three frames", () => {
    const nt = new NoteTracker(48000, -50);
    nt.frame(quiet, 0);
    const old = tone(110).map((v) => v * 0.045); // ≈ −30 dB, ringing
    for (let t = 16; t <= 96; t += 16) nt.frame(old, t);
    const fresh = tone(146.83).map((v) => v * 0.18); // ≈ −18 dB: 12 dB louder, but spread over three frames
    const onsets = [0.39, 0.78, 1, 1, 1, 1].map((p, i) => nt.frame(mixed(old, fresh, p), 112 + i * 16).onset);
    expect(onsets.filter(Boolean)).toHaveLength(1);
  });

  it("a decaying note wobbling around the gate is no pluck; falling clearly below re-arms it", () => {
    const nt = new NoteTracker(48000, -40);
    nt.frame(quiet, 0);
    const lvl = (db: number) => tone(110).map((v) => v * 10 ** ((db + 3) / 20));
    nt.frame(lvl(-20), 16); // the pluck
    const wobble = [-38, -42, -38, -42, -38].map((db, i) => nt.frame(lvl(db), 32 + i * 16).onset);
    expect(wobble).toEqual([false, false, false, false, false]);
    nt.frame(lvl(-50), 112); // 10 dB under the gate: armed again
    expect(nt.frame(lvl(-30), 128).onset).toBe(true);
  });
});
