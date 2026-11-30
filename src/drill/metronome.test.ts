import { describe, expect, it, vi } from "vitest";
import { beatsToSchedule, Metronome } from "./metronome";

function fakeCtx() {
  const oscs: { start: number; stopped: boolean; freq: number }[] = [];
  const ctx = {
    currentTime: 0,
    destination: {},
    createOscillator() {
      const o = { start: 0, stopped: false, freq: 0 };
      oscs.push(o);
      return {
        frequency: { set value(v: number) { o.freq = v; } },
        connect: (x: unknown) => x,
        start: (t: number) => { o.start = t; },
        stop: (t?: number) => { if (t === undefined || t <= ctx.currentTime) o.stopped = true; },
      };
    },
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x };
    },
  };
  return { ctx: ctx as unknown as AudioContext, oscs, raw: ctx };
}

describe("beatsToSchedule", () => {
  it("lists beat times before the horizon", () => {
    expect(beatsToSchedule(10, 11.5, 0.5)).toEqual([10, 10.5, 11]);
    expect(beatsToSchedule(10, 10, 0.5)).toEqual([]);
  });
});

describe("Metronome", () => {
  it("schedules 1.5 s ahead with accents and stops everything", () => {
    vi.useFakeTimers();
    const { ctx, oscs } = fakeCtx();
    const m = new Metronome(ctx);
    const seen: number[] = [];
    m.start(120, (beat) => ({ accent: beat % 4 === 0 }), (beat) => seen.push(beat));
    // 120 BPM = 0.5 s per beat, first beat at +0.1 → 0.1, 0.6, 1.1 (< 1.5)
    expect(oscs.map((o) => o.start)).toEqual([0.1, 0.6, 1.1]);
    expect(oscs[0].freq).toBe(1500);
    expect(oscs[1].freq).toBe(1000);
    m.stop();
    expect(oscs.every((o) => o.stopped)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(seen).toEqual([]);
    vi.useRealTimers();
  });
  it("resync replaces future beats from a given beat", () => {
    vi.useFakeTimers();
    const { ctx, oscs } = fakeCtx();
    const m = new Metronome(ctx);
    let version = "a";
    const tags: string[] = [];
    m.start(120, (beat) => { tags.push(`${version}${beat}`); return { accent: false }; }, () => {});
    version = "b";
    m.resync(1);
    expect(tags).toEqual(["a0", "a1", "a2", "b1", "b2"]);
    expect(oscs.filter((o) => o.stopped)).toHaveLength(2);
    m.stop();
    vi.useRealTimers();
  });
});

describe("Metronome after a stall", () => {
  it("skips beats whose time has passed instead of playing them in a burst", () => {
    vi.useFakeTimers();
    const { ctx, oscs, raw } = fakeCtx();
    const m = new Metronome(ctx);
    m.start(120, () => ({ accent: false }));
    const before = oscs.length;
    raw.currentTime = 10; // main thread hung for 10 s
    vi.advanceTimersByTime(30);
    const late = oscs.slice(before).filter((o) => o.start < raw.currentTime);
    expect(late).toEqual([]);
    expect(oscs.length).toBeGreaterThan(before);
    m.stop();
    vi.useRealTimers();
  });
});
