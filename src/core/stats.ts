/** input/corrected only for guitar answers; absent = keyboard. ms is always the real time. */
export type Attempt = { ts: number; ms: number; correct: boolean; input?: "guitar"; corrected?: true };
export type CardStats = { attempts: Attempt[]; total: number; wrong: number; firstSeen: number };

export const MAX_MS = 60_000;
/** Area cards have many places: they may take this long per place before an answer counts as walked away. */
export const MAX_MS_PER_PLACE = 15_000;
export const EMA_ALPHA = 0.3;
export const MIN_ATTEMPTS_SEATED = 3;

/**
 * Guitar answers are slower by nature: their time is read against the guitar target. Only name2pos and zone
 * cards are played, and for both the keyboard/guitar target ratio is name2pos/guitar (zones multiply both
 * by their positions), so one factor turns a guitar time into its keyboard equivalent.
 */
let guitarScale = 1;
export function setGuitarScale(targetMs: { name2pos: number; guitar: number }): void {
  guitarScale = targetMs.name2pos / targetMs.guitar;
}
export const effectiveMs = (a: Attempt): number => (a.input === "guitar" ? a.ms * guitarScale : a.ms);
const DAY_MS = 86_400_000;

export function recordAttempt(s: CardStats | undefined, a: Attempt, maxMs = MAX_MS): CardStats | undefined {
  if (a.ms > maxMs) return s; // walked away mid-question: never pollute the average
  return {
    attempts: [...(s?.attempts ?? []), a],
    total: (s?.total ?? 0) + 1,
    wrong: (s?.wrong ?? 0) + (a.correct ? 0 : 1),
    firstSeen: s?.firstSeen ?? a.ts,
  };
}

/** Card time (EMA of effective times) after each attempt. */
export function emaSeries(s: CardStats | undefined, targetMs: number): number[] {
  const out: number[] = [];
  for (const a of s?.attempts ?? []) {
    const eff = a.correct ? effectiveMs(a) : Math.max(effectiveMs(a), 2 * targetMs);
    out.push(out.length ? EMA_ALPHA * eff + (1 - EMA_ALPHA) * out[out.length - 1] : eff);
  }
  return out;
}

export function cardTimeMs(s: CardStats | undefined, targetMs: number): number | null {
  return emaSeries(s, targetMs).at(-1) ?? null;
}

export function confidence(s: CardStats | undefined, targetMs: number): number {
  const t = cardTimeMs(s, targetMs);
  return t === null ? 0 : targetMs / t;
}

export function isSeated(s: CardStats | undefined, targetMs: number): boolean {
  return (s?.attempts.length ?? 0) >= MIN_ATTEMPTS_SEATED && confidence(s, targetMs) >= 1;
}

export function recentErrors(s: CardStats | undefined): number {
  return (s?.attempts ?? []).slice(-5).filter((a) => !a.correct).length;
}

export function daysSinceSeen(s: CardStats | undefined, now: number): number {
  const last = s?.attempts.at(-1);
  return last ? (now - last.ts) / DAY_MS : 0;
}
