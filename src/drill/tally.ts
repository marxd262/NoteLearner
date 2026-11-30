import { t } from "../ui/i18n";

/** Drill round summary: how many passes and which notes went wrong where. Not saved anywhere. */
export type Tally = { cycles: number; errors: { pc: number; string: number; count: number }[] };

export function tallyAdd(tl: Tally, pc: number, string: number): Tally {
  const hit = tl.errors.find((e) => e.pc === pc && e.string === string);
  return {
    ...tl,
    errors: hit ? tl.errors.map((e) => (e === hit ? { ...e, count: e.count + 1 } : e)) : [...tl.errors, { pc, string, count: 1 }],
  };
}

const MAX_LISTED = 5;

/** "3 Durchgänge, 3 Fehler: C♯ auf Saite 3 (2×), F auf Saite 5" — fmt names one note on one string. */
export function summaryText(tl: Tally, fmt: (pc: number, string: number) => string): string {
  const td = t().drill;
  const total = tl.errors.reduce((n, e) => n + e.count, 0);
  if (!total) return td.summaryClean(tl.cycles);
  const list = tl.errors.slice(0, MAX_LISTED).map((e) => `${fmt(e.pc, e.string)}${e.count > 1 ? ` (${e.count}×)` : ""}`).join(", ");
  return td.summary(tl.cycles, total, list);
}
