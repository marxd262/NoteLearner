/** Synthetic signals for the audio tests (test-only). */
export function tone(hz: number, { sr = 48000, n = 2048, harmonics = [1] }: { sr?: number; n?: number; harmonics?: number[] } = {}) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((a, k) => (v += a * Math.sin((2 * Math.PI * (k + 1) * hz * i) / sr)));
    out[i] = v;
  }
  return out;
}

/** Uniform noise −1…1 with a fixed seed. */
export function noise(n = 2048) {
  let s = 1;
  return Float32Array.from({ length: n }, () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1);
}
