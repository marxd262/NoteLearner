import { describe, expect, it, vi } from "vitest";
import { createVoice } from "./voice";

/** A fake AudioContext that records what the player does with sources and gains. */
function fakeCtx() {
  const sources: { buffer: unknown; started: number | null; stopped: number | null }[] = [];
  const gains: { ramps: [number, number][]; set: [number, number][] }[] = [];
  const buffers: unknown[] = [];
  const ctx = {
    currentTime: 1,
    sampleRate: 44100,
    destination: {},
    close: vi.fn(async () => {}),
    createBuffer: vi.fn((_ch: number, len: number, sr: number) => {
      const b = { length: len, sampleRate: sr, copyToChannel: vi.fn() };
      buffers.push(b);
      return b;
    }),
    createBufferSource: () => {
      const s = { buffer: null as unknown, started: null as number | null, stopped: null as number | null, connect: (x: unknown) => x, start(t = 0) { s.started = t; }, stop(t = 0) { s.stopped = t; } };
      sources.push(s);
      return s;
    },
    createGain: () => {
      const g = { ramps: [] as [number, number][], set: [] as [number, number][], gain: { value: 1, setValueAtTime: (v: number, t: number) => void g.set.push([v, t]), linearRampToValueAtTime: (v: number, t: number) => void g.ramps.push([v, t]) }, connect: (x: unknown) => x };
      gains.push(g);
      return g;
    },
  };
  return { ctx, sources, gains, buffers };
}
const make = () => {
  const f = fakeCtx();
  const audio = vi.fn(() => f.ctx as unknown as AudioContext);
  return { ...f, audio, voice: createVoice(audio) };
};

describe("voice player", () => {
  it("no context before the first note; the first play creates it and starts one source", () => {
    const { audio, voice, sources } = make();
    expect(audio).not.toHaveBeenCalled();
    voice.play(1, 5);
    expect(audio).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(1);
    expect(sources[0].started).not.toBeNull();
  });

  it("a new note fades the previous one out", () => {
    const { voice, sources, gains, ctx } = make();
    voice.play(1, 5);
    ctx.currentTime = 2;
    voice.play(2, 7);
    expect(gains[0].ramps).toContainEqual([0, 2.03]);
    expect(sources[0].stopped).toBeCloseTo(2.03);
    expect(sources[1].started).not.toBeNull();
    expect(sources[1].stopped).toBeNull();
  });

  it("stop fades the running note out; with nothing playing it does nothing", () => {
    const { voice, sources, gains, ctx } = make();
    voice.stop(); // nothing yet: no context, no error
    voice.play(0, 0);
    ctx.currentTime = 3;
    voice.stop();
    expect(gains[0].ramps).toContainEqual([0, 3.03]);
    expect(sources[0].stopped).toBeCloseTo(3.03);
    voice.stop(); // already stopped: nothing new
    expect(gains[0].ramps).toHaveLength(1);
  });

  it("the same place is rendered once", () => {
    const { voice, buffers, sources } = make();
    voice.play(0, 5);
    voice.play(0, 5);
    expect(buffers).toHaveLength(1);
    expect(sources[1].buffer).toBe(sources[0].buffer);
  });

  it("dispose stops and closes the context", () => {
    const { voice, ctx, sources } = make();
    voice.play(3, 2);
    voice.dispose();
    expect(sources[0].stopped).not.toBeNull();
    expect(ctx.close).toHaveBeenCalled();
  });

  it("a browser without audio stays silent instead of breaking the page", () => {
    const voice = createVoice(() => { throw new Error("no AudioContext"); });
    expect(() => voice.play(0, 0)).not.toThrow();
    expect(() => voice.play(1, 2)).not.toThrow();
    expect(() => voice.stop()).not.toThrow();
    expect(() => voice.dispose()).not.toThrow();
  });
});
