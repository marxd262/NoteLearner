import { t } from "./i18n";

/** Number in the current language's format ("1,42" / "1.42"). */
export const num = (n: number, digits: number) =>
  n.toLocaleString(t().locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const secs = (ms: number, digits = 2) => `${num(ms / 1000, digits)} s`;
export const kbd = (k: string) => `<span class="kbd">${k}</span>`;

/** "24 min" / "1 h 4 min" */
export function durationText(ms: number): string {
  const min = Math.floor(ms / 60_000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}
