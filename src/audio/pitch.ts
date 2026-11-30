import type { Instrument } from "../core/instrument";

/** Detection range: drop tunings down to the 24th fret of the high e. */
export const MIN_HZ = 60;
export const MAX_HZ = 1400;
export const YIN_THRESHOLD = 0.15;

/**
 * YIN pitch estimate (de Cheveigné & Kawahara 2002): cumulative mean normalised difference,
 * first dip under the threshold, then the bottom of that dip, refined by a parabola.
 */
export function yin(buf: Float32Array, sampleRate: number, opts: { minHz?: number; maxHz?: number } = {}): { hz: number; clarity: number } | null {
  const maxLag = Math.floor(sampleRate / (opts.minHz ?? MIN_HZ));
  const minLag = Math.max(2, Math.floor(sampleRate / (opts.maxHz ?? MAX_HZ)));
  const w = buf.length - maxLag;
  if (w < maxLag) return null;
  const d = new Float32Array(maxLag + 2);
  for (let tau = 1; tau <= maxLag + 1; tau++) {
    let sum = 0;
    for (let i = 0; i < w; i++) {
      const diff = buf[i] - buf[i + tau];
      sum += diff * diff;
    }
    d[tau] = sum;
  }
  // cumulative mean normalised difference d′
  d[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxLag + 1; tau++) {
    running += d[tau];
    d[tau] = running > 0 ? (d[tau] * tau) / running : 1;
  }
  let tau = -1;
  for (let t = minLag; t <= maxLag; t++) {
    if (d[t] < YIN_THRESHOLD) {
      while (t + 1 <= maxLag && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  const clarity = 1 - d[tau]; // > 1 − YIN_THRESHOLD by construction: the dip passed the threshold above
  const [a, b, c] = [d[tau - 1], d[tau], d[tau + 1]];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return { hz: sampleRate / (tau + Math.max(-1, Math.min(1, shift))), clarity };
}

export const midiFromHz = (hz: number): number => 69 + 12 * Math.log2(hz / 440);

/** Cents from the nearest equal-tempered note (A4 = 440 Hz), −50 … +50. */
export function centsOff(hz: number): number {
  const m = midiFromHz(hz);
  return Math.round(100 * (m - Math.round(m))) || 0;
}

export function rmsDb(buf: Float32Array): number {
  let sum = 0;
  for (const v of buf) sum += v * v;
  return 20 * Math.log10(Math.sqrt(sum / buf.length));
}

/** Every string/fret (0…inst.frets) that sounds exactly this MIDI note, low string first. */
export function positionsFor(inst: Instrument, midi: number): { string: number; fret: number }[] {
  return inst.strings.flatMap((open, string) => {
    const fret = midi - open;
    return fret >= 0 && fret <= inst.frets ? [{ string, fret }] : [];
  });
}

/** The open string closest to the note; the lower one on a tie. */
export function nearestOpenString(inst: Instrument, midi: number): number {
  let best = 0;
  inst.strings.forEach((open, s) => {
    if (Math.abs(open - midi) < Math.abs(inst.strings[best] - midi)) best = s;
  });
  return best;
}
