import { describe, expect, it } from "vitest";
import { type AppState, defaultState, normalizeState } from "../core/store";
import { ctxToPerfMs } from "./beat-clock";
import { BeatJudge } from "./beat-judge";
import { summaryText, type Tally, tallyAdd } from "./tally";

const is = (n: number) => (m: number) => m === n;

describe("BeatJudge", () => {
  it("right note on the beat, 200 ms early or late is right with its offset", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45));
    j.answer(45, 3800);
    expect(j.poll(3800)).toEqual([{ beat: 4, result: "right", midi: 45, offsetMs: -200 }]);
  });

  it("a wrong note gives the played note and its offset", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45));
    j.answer(47, 4100);
    expect(j.poll(4100)).toEqual([{ beat: 4, result: "wrong", midi: 47, offsetMs: 100 }]);
  });

  it("no pluck in the window is none once the window has closed", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45));
    expect(j.poll(4500)).toEqual([]); // the window has closed, but a late answer may still be on its way
    expect(j.poll(4749)).toEqual([]);
    expect(j.poll(4750)).toEqual([{ beat: 4, result: "none", midi: null, offsetMs: null }]);
    expect(j.poll(6000)).toEqual([]);
  });

  it("two plucks in one window: the first counts, the second is no answer for the next beat", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45));
    j.add(5, 5000, 1000, is(45));
    j.answer(45, 4100);
    j.answer(45, 4300);
    expect(j.poll(5750)).toEqual([
      { beat: 4, result: "right", midi: 45, offsetMs: 100 },
      { beat: 5, result: "none", midi: null, offsetMs: null },
    ]);
  });

  it("a pluck exactly between two beats falls into the later window (half-open)", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45));
    j.add(5, 5000, 1000, is(50));
    j.answer(50, 4500);
    expect(j.poll(5600)).toEqual([
      { beat: 4, result: "none", midi: null, offsetMs: null },
      { beat: 5, result: "right", midi: 50, offsetMs: -500 },
    ]);
  });

  it("acceptsAt picks the check of the beat around that time", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45));
    j.add(5, 5000, 1000, is(50));
    expect(j.acceptsAt(4200)(45)).toBe(true);
    expect(j.acceptsAt(4600)(50)).toBe(true);
    expect(j.acceptsAt(4600)(45)).toBe(false);
    expect(j.acceptsAt(9000)(45)).toBe(false);
  });

  it("dropFrom discards open beats; they get no result", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45));
    j.add(5, 5000, 1000, is(45));
    j.dropFrom(5);
    expect(j.poll(9000)).toEqual([{ beat: 4, result: "none", midi: null, offsetMs: null }]);
  });

  it("each beat keeps its own window when the tempo changes", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 1000, is(45)); // 60 BPM
    j.add(5, 4500, 500, is(45)); // then 120 BPM: window [4250, 4750)
    j.answer(45, 4300);
    expect(j.poll(4800)).toEqual([
      { beat: 4, result: "none", midi: null, offsetMs: null },
      { beat: 5, result: "right", midi: 45, offsetMs: -200 },
    ]);
  });
});

describe("BeatJudge: late answers (review fix)", () => {
  it("an answer reported after the window closed still belongs to the beat of its pluck", () => {
    const j = new BeatJudge();
    j.add(4, 4000, 500, is(45)); // window [3750, 4250)
    expect(j.poll(4300)).toEqual([]); // 50 ms after the window: not decided yet
    j.answer(47, 4240); // a wrong note plucked at the edge, reported 160 ms later (the 150 ms answer window)
    expect(j.poll(4400)).toEqual([{ beat: 4, result: "wrong", midi: 47, offsetMs: 240 }]);
  });
});

describe("ctxToPerfMs", () => {
  it("uses getOutputTimestamp, else currentTime", () => {
    expect(ctxToPerfMs({ currentTime: 10, getOutputTimestamp: () => ({ contextTime: 9.9, performanceTime: 5000 }) }, 11)).toBeCloseTo(6100);
    expect(ctxToPerfMs({ currentTime: 10 }, 11, 2000)).toBeCloseTo(3000);
    expect(ctxToPerfMs({ currentTime: 10, getOutputTimestamp: () => ({}) }, 11, 2000)).toBeCloseTo(3000);
    // a fresh context reports zeros until its output runs: that is no clock
    expect(ctxToPerfMs({ currentTime: 0.3, getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }) }, 1.3, 2000)).toBeCloseTo(3000);
  });
});

describe("tally", () => {
  const fmt = (pc: number, s: number) => `${["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][pc]} auf Saite ${s}`;
  it("groups errors by note and string, at most 5, or says 'keine Fehler'", () => {
    let t: Tally = { cycles: 3, errors: [] };
    expect(summaryText(t, fmt)).toBe("3 Durchgänge, keine Fehler");
    t = tallyAdd(tallyAdd(tallyAdd(t, 1, 3), 1, 3), 5, 5);
    expect(summaryText(t, fmt)).toBe("3 Durchgänge, 3 Fehler: C♯ auf Saite 3 (2×), F auf Saite 5");
    for (let pc = 6; pc < 12; pc++) t = tallyAdd(t, pc, 1);
    expect(summaryText(t, fmt).split(", ").length).toBeLessThanOrEqual(1 + 5 + 1);
  });
});

describe("settings.drill.step1Metronome", () => {
  it("defaults to false and is normalised", () => {
    expect(defaultState().settings.drill.step1Metronome).toBe(false);
    const raw = JSON.parse(JSON.stringify(defaultState()));
    raw.settings.drill.step1Metronome = "yes";
    expect((normalizeState(raw) as AppState).settings.drill.step1Metronome).toBe(false);
    raw.settings.drill.step1Metronome = true;
    expect((normalizeState(raw) as AppState).settings.drill.step1Metronome).toBe(true);
  });
});
