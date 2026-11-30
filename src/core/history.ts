import { type CardStats, effectiveMs, emaSeries } from "./stats";

/** ms is the effective (keyboard-equivalent) time, so one line compares keyboard and guitar answers. */
export type Point = { ms: number; correct: boolean; conf: number; guitar: boolean; corrected: boolean };

export function historySeries(s: CardStats | undefined, targetMs: number): Point[] {
  const ema = emaSeries(s, targetMs);
  return (s?.attempts ?? []).map((a, i) => ({
    ms: effectiveMs(a), correct: a.correct, conf: targetMs / ema[i], guitar: a.input === "guitar", corrected: a.corrected === true,
  }));
}
