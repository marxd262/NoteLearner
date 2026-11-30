import { dayStart, type Interval, type Tool, TOOLS, totalsByTool } from "../core/practice";
import { durationText } from "./fmt";
import { t } from "./i18n";

const DAY_MS = 86_400_000;

export const sumMs = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

/** The last n days ending today, each with its totals per tool. */
export function lastDays(log: Interval[], n: number, now: number) {
  const today = dayStart(now);
  return Array.from({ length: n }, (_, i) => {
    const from = dayStart(today - (n - 1 - i) * DAY_MS + DAY_MS / 2); // DST-safe: aim at the middle of the day
    const to = i === n - 1 ? now + 1 : dayStart(from + DAY_MS + DAY_MS / 2);
    return { from, totals: totalsByTool(log, from, to) };
  });
}

/** Stacked day bars, one colour per tool; label is the weekday (7 days) or the day of month (longer). */
export function dayBars(days: ReturnType<typeof lastDays>): string {
  const tp = t().tracker;
  const max = Math.max(30 * 60_000, ...days.map((d) => sumMs(d.totals)));
  const short = days.length <= 7;
  return `<div class="days${short ? "" : " days-long"}" style="grid-template-columns: repeat(${days.length}, 1fr)">${days
    .map((d) => {
      const date = new Date(d.from);
      const name = tp.days[date.getDay()];
      const used = TOOLS.filter((k) => d.totals[k]);
      const tip = [short ? name : `${name} ${date.toLocaleDateString(t().locale, { day: "numeric", month: "numeric" })}`,
        ...(used.length ? used.map((k) => `${tp.tools[k]} ${durationText(d.totals[k])}`) : ["0 min"])].join(" · ");
      const segs = used
        .map((k) => `<span class="seg tool-${k}" style="height:${((d.totals[k] / max) * 100).toFixed(1)}%"></span>`)
        .join("");
      return `<div class="day" data-day title="${tip}"><div class="stack">${segs}</div><span class="day-label">${short ? name : date.getDate()}</span></div>`;
    })
    .join("")}</div>`;
}

/** "● Karten 24 min  ● Drill 40 min" for every tool with time. */
export function toolSplit(totals: Record<Tool, number>): string {
  const tp = t().tracker;
  return TOOLS.filter((k) => totals[k])
    .map((k) => `<span class="split-item"><span class="dot tool-${k}"></span>${tp.tools[k]} ${durationText(totals[k])}</span>`)
    .join("");
}
