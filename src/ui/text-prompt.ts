import { t } from "./i18n";

/** "Saite 3 · Bund 5" or "Bund 5 · Saite 3" by chance (rng < 0.5: string first); fret 0 is "leere Saite 3". */
export function textPrompt(stringNo: number, fret: number, rng: () => number): string {
  const p = t().session.textPrompt;
  if (fret === 0) return p.open(stringNo);
  return rng() < 0.5 ? p.stringFirst(stringNo, fret) : p.fretFirst(stringNo, fret);
}
