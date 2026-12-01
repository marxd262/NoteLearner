/**
 * The note of a place, as an electric guitar through a soft drive and a box (spec
 * docs/design/2026-12-01-ton-beim-antworten-design.md §6). The string model is an extended Karplus-Strong loop
 * calibrated on a dry recording of a real guitar: start spectrum with pick and pickup notches, per-harmonic decay
 * measured separately for wound and plain strings. The box is eight biquads fitted to a measured tone curve.
 * All numbers are measured — do not retune them by ear without a new recording.
 */

const OPEN = [40, 45, 50, 55, 59, 64]; // low E … high e (MIDI)
const DURATION_S = 2.2;
const PICK = 0.23; // pick and pickup: fraction of the open string from the bridge
const PICKUP = 0.175;
const SLOPE = 1.7; // start spectrum falls as k^−1.7
/** Measured decay in dB/s of a partial at F kHz. */
const DECAY = {
  wound: (F: number) => -5.6 - 1.63 * F - 5.11 * F * F,
  plain: (F: number) => -5.53 - 7.52 * F + 0.17 * F * F,
};
const DRY_PEAK = 0.221; // level of the dry recording the drive was measured at
const DRIVE = 6;
export type Biquad = { type: "hp" | "lp" | "peak"; f: number; q: number; g: number };
const BOX: Biquad[] = [
  { type: "hp", f: 95.026, q: 0.707, g: 0 },
  { type: "lp", f: 2267.071, q: 0.707, g: 0 },
  { type: "peak", f: 98.925, q: 0.958, g: 16.805 },
  { type: "peak", f: 253.174, q: 2.297, g: 2.468 },
  { type: "peak", f: 503.872, q: 2.871, g: -2.982 },
  { type: "peak", f: 2556.175, q: 0.493, g: 18.168 },
  { type: "peak", f: 3554.579, q: 0.882, g: 11.042 },
  { type: "peak", f: 7245.022, q: 0.493, g: -27.817 },
];
const OUT_GAIN = 1.8 * 10 ** (-0.224 / 20);
const MAX_PEAK = 0.9;

/** Phase delay (samples) of y = b·x + c·y[−1] at radian frequency w. */
const onePoleDelay = (c: number, w: number) => Math.atan2(c * Math.sin(w), 1 - c * Math.cos(w)) / w;

/** Deterministic noise in [−1, 1). */
function lcg(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

/** One-pole loop filter g(1+a)/(1+a·z^−1) whose decay of harmonics 1..10 follows the measured curve. */
function loopFilter(freq: number, sr: number, wound: boolean) {
  const D = wound ? DECAY.wound : DECAY.plain;
  const perPeriod = (F: number) => Math.min(-0.002, D(F / 1000) / freq); // dB per loop pass
  const w1 = (2 * Math.PI * freq) / sr;
  let best = { e: Infinity, g: 0.99, a: 0 };
  for (let a = -0.7; a <= 0.0001; a += 0.005) {
    const g = (10 ** (perPeriod(freq) / 20) * Math.hypot(1 + a * Math.cos(w1), a * Math.sin(w1))) / (1 + a);
    let e = 0;
    for (let k = 2; k <= 10 && k * freq < sr / 2; k++) {
      const w = (2 * Math.PI * k * freq) / sr;
      const mag = (g * (1 + a)) / Math.hypot(1 + a * Math.cos(w), a * Math.sin(w));
      e += (20 * Math.log10(mag) - perPeriod(k * freq)) ** 2 / k;
    }
    if (e < best.e) best = { e, g, a };
  }
  return { b: best.g * (1 + best.a), c: -best.a };
}

/** The plucked string: a single delay loop tuned by a first-order allpass (fractional part in [0.418, 1.418)). */
function pluck(freq: number, sr: number, string: number, fret: number, n: number): Float32Array<ArrayBuffer> {
  const { b, c } = loopFilter(freq, sr, string < 3);
  const P = sr / freq - onePoleDelay(c, (2 * Math.PI * freq) / sr);
  const N = Math.floor(P - 0.418);
  const d = P - N;
  const eta = (1 - d) / (1 + d);
  // excitation: one period from the measured start spectrum; pick and pickup points scale with the fretted length
  const scale = 2 ** (fret / 12);
  const bp = Math.min(0.5, PICK * scale), bu = Math.min(0.5, PICKUP * scale);
  const P0 = sr / freq, len = Math.round(P0), K = Math.floor((0.45 * sr) / freq);
  const amp = Array.from({ length: K }, (_, i) => Math.sin(Math.PI * (i + 1) * bp) * Math.sin(Math.PI * (i + 1) * bu) * (i + 1) ** -SLOPE);
  const rnd = lcg(string * 31 + fret + 1);
  const input = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let v = 0;
    for (let k = 1; k <= K; k++) v += amp[k - 1] * Math.sin((2 * Math.PI * k * i) / P0);
    input[i] = v + 0.02 * rnd(); // a trace of pick noise
  }
  const out = new Float32Array(n);
  const line = new Float32Array(N);
  let w = 0, apX = 0, apY = 0, y1 = 0;
  for (let i = 0; i < n; i++) {
    const f = (y1 = b * line[w] + c * y1);
    const a = eta * f + apX - eta * apY;
    apX = f;
    apY = a;
    const y = (i < len ? input[i] : 0) + a;
    line[w] = y;
    w = (w + 1) % N;
    out[i] = y;
  }
  // DC block, normalise to 0.8, fade the last 0.1 s
  let px = 0, py = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const y = 0.999 * (py + out[i] - px);
    px = out[i];
    py = y;
    out[i] = y;
    peak = Math.max(peak, Math.abs(y));
  }
  const fade = Math.round(0.1 * sr);
  for (let i = 0; i < n; i++) out[i] = (out[i] / (peak || 1)) * 0.8 * (i > n - fade ? (n - i) / fade : 1);
  return out;
}

/** RBJ cookbook coefficients with the semantics of Web Audio's BiquadFilterNode (as heard in the approved prototype). */
function coefficients({ type, f, q, g }: Biquad, sr: number): [number, number, number, number, number, number] {
  // Web Audio reads Q in dB for high-/low-pass and linearly for peaking; the approved prototype played through it
  const qLin = type === "peak" ? q : 10 ** (q / 20);
  const w0 = (2 * Math.PI * f) / sr, cw = Math.cos(w0), al = Math.sin(w0) / (2 * qLin), A = 10 ** (g / 40);
  if (type === "hp") return [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + al, -2 * cw, 1 - al];
  if (type === "lp") return [(1 - cw) / 2, 1 - cw, (1 - cw) / 2, 1 + al, -2 * cw, 1 - al];
  return [1 + al * A, -2 * cw, 1 - al * A, 1 + al / A, -2 * cw, 1 - al / A];
}

/** Gain in dB of one box filter at a frequency (for tests and checks). */
export function biquadGainDb(b: Biquad, at: number, sr: number): number {
  const [b0, b1, b2, a0, a1, a2] = coefficients(b, sr);
  const w = (2 * Math.PI * at) / sr;
  const num = Math.hypot(b0 + b1 * Math.cos(w) + b2 * Math.cos(2 * w), b1 * Math.sin(w) + b2 * Math.sin(2 * w));
  const den = Math.hypot(a0 + a1 * Math.cos(w) + a2 * Math.cos(2 * w), a1 * Math.sin(w) + a2 * Math.sin(2 * w));
  return 20 * Math.log10(num / den);
}

function biquad(x: Float32Array, sr: number, b: Biquad) {
  const [b0, b1, b2, a0, a1, a2] = coefficients(b, sr);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
}

/** The note at a place (string 0 = low E), ready to play: 2.2 s, peak roughly 0.5–0.9. */
export function renderNote(string: number, fret: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const freq = 440 * 2 ** ((OPEN[string] + fret - 69) / 12);
  const x = pluck(freq, sampleRate, string, fret, Math.round(DURATION_S * sampleRate));
  const pre = DRY_PEAK / 0.8; // the drive was measured at the dry recording's level
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(DRIVE * pre * x[i]) / DRIVE;
  for (const f of BOX) biquad(x, sampleRate, f);
  // the measured gain leaves low, punchy notes up to 1.4: cap those at 0.9 so nothing clips, keep the rest as is
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v * OUT_GAIN));
  const gain = OUT_GAIN * Math.min(1, MAX_PEAK / peak);
  for (let i = 0; i < x.length; i++) x[i] *= gain;
  return x;
}
