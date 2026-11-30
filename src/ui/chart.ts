import { t } from "./i18n";

/** Small SVG line chart with a dashed reference line; `bad` points are red, `diamond` marks a played answer, `ring` a corrected one. */
export function lineChart(
  values: number[],
  opts: {
    ref: number; width?: number; height?: number; bad?: boolean[]; shape?: ("dot" | "diamond")[]; ring?: boolean[];
    fmt: (v: number) => string; title: string;
  },
): string {
  const w = opts.width ?? 260;
  const h = opts.height ?? 80;
  const pad = 6;
  const max = Math.max(opts.ref, ...values) * 1.1;
  const x = (i: number) => (values.length === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (values.length - 1));
  const y = (v: number) => h - pad - (v / max) * (h - 2 * pad);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const dots = values
    .map((v, i) => {
      const [cx, cy] = [x(i).toFixed(1), y(v).toFixed(1)];
      const cls = opts.bad?.[i] ? "bad" : "pt";
      const mark = opts.shape?.[i] === "diamond"
        ? `<path class="${cls} diamond" d="M${cx} ${(+cy - 3.5).toFixed(1)}l3.5 3.5-3.5 3.5-3.5-3.5z"/>`
        : `<circle cx="${cx}" cy="${cy}" r="2.5" class="${cls}"/>`;
      return mark + (opts.ring?.[i] ? `<circle cx="${cx}" cy="${cy}" r="5" class="ring"/>` : "");
    })
    .join("");
  return `<div class="chart"><div class="chart-title">${opts.title} · ${t().popup.latest} ${opts.fmt(values.at(-1)!)}</div>
<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><line x1="0" x2="${w}" y1="${y(opts.ref)}" y2="${y(opts.ref)}" class="ref"/>
<polyline points="${pts}" class="line"/>${dots}</svg></div>`;
}
