import { type Direction, type Position, unlockOrder } from "./cards";
import type { Instrument } from "./instrument";
import type { StatsOf } from "./select";
import { cardTimeMs, confidence, EMA_ALPHA, isSeated, MIN_ATTEMPTS_SEATED, type CardStats } from "./stats";
import { unlockedCardIds } from "./unlock";

export type Missing = { cardId: string; conf: number; needed: number | null };
export type Outlook = { unlocked: number; total: number; next: Position | null; missing: Missing[]; answers: number | null };

const MAX_STEPS = 100;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Correct answers still needed at the current pace (median of the last 5 correct times); null = not foreseeable. */
export function neededAnswers(s: CardStats | undefined, targetMs: number): number | null {
  const correct = (s?.attempts ?? []).filter((a) => a.correct).slice(-5).map((a) => a.ms);
  if (!s || !correct.length) return null;
  const p = median(correct);
  if (p >= targetMs) return null;
  let ema = cardTimeMs(s, targetMs)!;
  const n = s.attempts.length;
  let k = 0;
  while (!(ema <= targetMs && n + k >= MIN_ATTEMPTS_SEATED)) {
    if (++k > MAX_STEPS) return null;
    ema = EMA_ALPHA * p + (1 - EMA_ALPHA) * ema;
  }
  return k;
}

export function outlook(
  inst: Instrument,
  dir: Direction,
  idx: number[],
  statsOf: StatsOf,
  targetMs: number,
  poolWeights: { id: string; w: number }[],
): Outlook {
  const order = unlockOrder(inst);
  const have = new Set(idx);
  const nextIdx = order.findIndex((_, i) => !have.has(i));
  const ids = unlockedCardIds(inst, dir, idx);
  const allIds = unlockedCardIds(inst, dir, order.map((_, i) => i));
  const missing = [...ids]
    .filter((id) => !isSeated(statsOf(id), targetMs))
    .map((id) => ({ cardId: id, conf: confidence(statsOf(id), targetMs), needed: neededAnswers(statsOf(id), targetMs) }))
    .sort((a, b) => a.conf - b.conf);

  let answers: number | null = 0;
  if (missing.length) {
    const ws = new Map(poolWeights.map((p) => [p.id, p.w]));
    const total = poolWeights.reduce((a, p) => a + p.w, 0);
    const share = missing.reduce((a, m) => a + (ws.get(m.cardId) ?? 0), 0) / (total || 1);
    answers =
      share <= 0 || missing.some((m) => m.needed === null)
        ? null
        : Math.ceil(missing.reduce((a, m) => a + m.needed!, 0) / share);
  }
  return { unlocked: ids.size, total: allIds.size, next: nextIdx < 0 ? null : order[nextIdx], missing, answers };
}
