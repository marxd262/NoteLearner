import { emptyPractice } from "./practice";
import { type AppState, serialize } from "./store";

const DAY_MS = 86_400_000;
const WINDOW_DAYS = 30;

/** Serialized size (characters) split by what takes the space. */
export function storageBreakdown(state: AppState) {
  const total = serialize(state).length;
  const cards = total - serialize({ ...state, cards: {} }).length;
  const practice = total - serialize({ ...state, practice: emptyPractice() }).length;
  return { total, cards, practice, rest: total - cards - practice };
}

/** Days until `limit` is reached at the pace of the last 30 days; null without recent activity. */
export function daysLeft(state: AppState, now: number, limit: number): number | null {
  const b = storageBreakdown(state);
  const from = now - WINDOW_DAYS * DAY_MS;
  const attempts = Object.values(state.cards).flatMap((c) => c.attempts);
  const recentAttempts = attempts.filter((a) => a.ts >= from).length;
  const recentEntries = state.practice.log.filter((i) => i.start >= from).length;
  const perAttempt = attempts.length ? b.cards / attempts.length : 0;
  const perEntry = state.practice.log.length ? b.practice / state.practice.log.length : 0;
  const perDay = (recentAttempts * perAttempt + recentEntries * perEntry) / WINDOW_DAYS;
  if (perDay <= 0) return null;
  return Math.max(0, limit - b.total) / perDay;
}
