import { describe, expect, it } from "vitest";
import { biquadGainDb, renderNote } from "./guitar-voice";
import { yin } from "./pitch";

const OPEN = [40, 45, 50, 55, 59, 64];
const hz = (s: number, f: number) => 440 * 2 ** ((OPEN[s] + f - 69) / 12);
const rms = (x: Float32Array, sr: number, from: number, to: number) => {
  const a = x.subarray(Math.round(from * sr), Math.round(to * sr));
  return Math.sqrt(a.reduce((q, v) => q + v * v, 0) / a.length);
};
/** Magnitude of one frequency over a stretch of the note (single-bin DFT). */
function bin(x: Float32Array, sr: number, f: number, from: number, to: number) {
  let re = 0, im = 0;
  for (let i = Math.round(from * sr); i < Math.round(to * sr); i++) {
    const p = (2 * Math.PI * f * i) / sr;
    re += x[i] * Math.cos(p);
    im -= x[i] * Math.sin(p);
  }
  return Math.hypot(re, im);
}

// renders whole notes: CPU-bound, and slow on a shared CI runner with every test file in parallel
describe("guitar voice", { timeout: 30_000 }, () => {
  it("every place is in tune (±3 cents) at 44.1 and 48 kHz", () => {
    for (const sr of [44100, 48000])
      for (let s = 0; s < 6; s++)
        for (let f = 0; f <= 12; f++) {
          const note = renderNote(s, f, sr);
          const at = Math.round(0.3 * sr);
          const r = yin(note.subarray(at, at + 4096), sr)!;
          expect(Math.abs(1200 * Math.log2(r.hz / hz(s, f))), `string ${6 - s} fret ${f} at ${sr}`).toBeLessThan(3);
        }
  });

  it("open strings carry the pickup fingerprint: the 4th harmonic is weaker than the 3rd", () => {
    for (let s = 0; s < 6; s++) {
      const note = renderNote(s, 0, 44100);
      const f = hz(s, 0);
      expect(bin(note, 44100, 4 * f, 0.1, 0.3), `string ${6 - s}`).toBeLessThan(bin(note, 44100, 3 * f, 0.1, 0.3));
    }
  });

  it("the note decays about as much as the recorded guitar with its amp", () => {
    // drop from 0.05–0.25 s to 1.4–1.6 s measured on the user's amp recording: 1.9, 3.0, 10.3, 21.2 dB
    for (const [s, f, real] of [[0, 0, 1.9], [0, 12, 3.0], [5, 0, 10.3], [5, 12, 21.2]]) {
      const note = renderNote(s, f, 44100);
      const drop = 20 * Math.log10(rms(note, 44100, 0.05, 0.25) / rms(note, 44100, 1.4, 1.6));
      expect(drop, `string ${6 - s} fret ${f}`).toBeGreaterThan(1);
      expect(Math.abs(drop - real), `string ${6 - s} fret ${f}`).toBeLessThan(10);
    }
  });

  it("the level is in range and the note is 2.2 s long", () => {
    for (let s = 0; s < 6; s++)
      for (let f = 0; f <= 12; f++) {
        const note = renderNote(s, f, 44100);
        const peak = note.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        expect(peak, `string ${6 - s} fret ${f}`).toBeGreaterThan(0.4);
        expect(peak, `string ${6 - s} fret ${f}`).toBeLessThanOrEqual(0.9 + 1e-6); // never clips in the browser
        expect(note.length).toBe(Math.round(2.2 * 44100));
      }
  });

  it("renders a note quickly", () => {
    renderNote(1, 3, 48000); // warm-up (JIT)
    const t = performance.now();
    renderNote(0, 0, 48000);
    expect(performance.now() - t).toBeLessThan(250);
  });

  it("is deterministic", () => {
    expect(renderNote(2, 7, 44100)).toEqual(renderNote(2, 7, 44100));
  });

  it("the box filters behave like Web Audio's BiquadFilterNode, which the approved prototype used", () => {
    // high-pass and low-pass read Q in dB there: Q 0.707 → linear 10^(0.707/20), +0.71 dB at the cutoff
    expect(biquadGainDb({ type: "lp", f: 2267.071, q: 0.707, g: 0 }, 2267.071, 44100)).toBeCloseTo(0.707, 1);
    expect(biquadGainDb({ type: "hp", f: 95.026, q: 0.707, g: 0 }, 95.026, 44100)).toBeCloseTo(0.707, 1);
    // peaking reads Q linearly: exactly the gain at the centre
    expect(biquadGainDb({ type: "peak", f: 2556.175, q: 0.493, g: 18.168 }, 2556.175, 44100)).toBeCloseTo(18.168, 1);
  });
});
