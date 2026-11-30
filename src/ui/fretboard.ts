import { type Instrument, pitchClass } from "../core/instrument";
import { label, t } from "./i18n";

export type Mark = {
  string: number;
  fret: number;
  kind: "target" | "correct" | "wrong" | "same" | "heat";
  color?: string;
  label?: string;
  cardId?: string;
  ring?: boolean; // outline, e.g. the next position to unlock
  locked?: boolean; // drawn as a small unlit dot
};

const NS = "http://www.w3.org/2000/svg";
const W = 1000;
const LABEL_W = 30;
const NUT_W = 50;
const PAD = 20;
const SPACING = 34;
const INLAYS = [3, 5, 7, 9];

/** Gradients for the neck materials; identical in every instance, so repeated ids are harmless. */
function materials(svg: SVGSVGElement) {
  const defs = el("defs", {}, svg);
  const wood = el("linearGradient", { id: "nl-wood", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  for (const [o, c] of [["0", "#3d2619"], ["0.5", "#2f1d13"], ["1", "#392317"]]) el("stop", { offset: o, "stop-color": c }, wood);
  const pearl = el("radialGradient", { id: "nl-pearl", cx: "40%", cy: "35%", r: "70%" }, defs);
  for (const [o, c] of [["0", "#fbf8f1"], ["0.6", "#ded7c9"], ["1", "#b7c3cb"]]) el("stop", { offset: o, "stop-color": c }, pearl);
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
}

/** Open-string name; a note that already names a lower string is written small (E … e). */
export function stringName(inst: Instrument, s: number): string {
  const name = label(pitchClass(inst, s, 0), "sharp");
  const repeated = inst.strings.slice(0, s).some((_, lower) => pitchClass(inst, lower, 0) === pitchClass(inst, s, 0));
  return repeated ? name.toLowerCase() : name;
}

export function renderFretboard(
  inst: Instrument,
  opts: {
    marks?: Mark[];
    highlightString?: number;
    zone?: [number, number]; // frets of a zone question, shaded
    labels?: boolean;
    onFretClick?: (string: number, fret: number) => void;
    onMarkHover?: (m: Mark | null, ev: MouseEvent) => void;
  } = {},
): SVGSVGElement {
  const n = inst.strings.length;
  const cellW = (W - LABEL_W - NUT_W - PAD) / inst.frets;
  const nutX = LABEL_W + NUT_W;
  const endX = nutX + cellW * inst.frets;
  const h = PAD * 2 + SPACING * (n - 1);
  const y = (s: number) => PAD + (n - 1 - s) * SPACING; // high string on top
  const x = (f: number) => (f === 0 ? LABEL_W + NUT_W / 2 : nutX + cellW * (f - 0.5));
  const midY = (y(0) + y(n - 1)) / 2;

  const svg = el("svg", { viewBox: `0 0 ${W} ${h}`, class: "fretboard", role: "img", "aria-label": t().fretboard });
  materials(svg);

  // the neck: rosewood board, pearl inlays, nickel frets, bone nut, strings thinning toward the treble side
  const top = y(n - 1) - 14;
  const bottom = y(0) + 14;
  el("rect", { x: nutX, y: top, width: endX - nutX, height: bottom - top, fill: "url(#nl-wood)", class: "board" }, svg);
  for (const [yy, cls] of [[top + 0.5, "edge"], [bottom - 0.5, "edge"]] as const)
    el("line", { x1: nutX, y1: yy, x2: endX, y2: yy, class: cls }, svg);
  for (const f of [...INLAYS, 12]) {
    if (f > inst.frets) continue;
    el("rect", { x: nutX + cellW * (f - 1), y: top, width: cellW, height: bottom - top, class: "inlay-band" }, svg);
  }
  if (opts.zone) {
    const [from, to] = opts.zone;
    const left = from === 0 ? LABEL_W : nutX + cellW * (from - 1);
    el("rect", { x: left, y: top, width: nutX + cellW * to - left, height: bottom - top, class: "zone-band" }, svg);
  }
  for (const f of INLAYS) if (f <= inst.frets) el("circle", { cx: x(f), cy: midY, r: 7, class: "inlay", fill: "url(#nl-pearl)" }, svg);
  if (inst.frets >= 12)
    for (const dy of [-SPACING, SPACING]) el("circle", { cx: x(12), cy: midY + dy, r: 7, class: "inlay", fill: "url(#nl-pearl)" }, svg);

  for (let f = 1; f <= inst.frets; f++) {
    const fx = nutX + cellW * f;
    el("line", { x1: fx, y1: top, x2: fx, y2: bottom, class: "fret" }, svg);
    el("line", { x1: fx - 0.75, y1: top, x2: fx - 0.75, y2: bottom, class: "fret-hi" }, svg);
  }
  el("rect", { x: nutX - 4, y: top - 2, width: 7, height: bottom - top + 4, rx: 1.5, class: "nut" }, svg);

  for (let s = 0; s < n; s++) {
    const hl = s === opts.highlightString;
    const gauge = 1.2 + (2.4 * (n - 1 - s)) / Math.max(1, n - 1); // low string thickest
    const wound = s < n / 2;
    el("line", {
      x1: LABEL_W + 6, y1: y(s), x2: endX, y2: y(s),
      class: `string${wound ? " wound" : ""}${hl ? " hl" : ""}`,
      style: `stroke-width: ${(hl ? gauge + 1.6 : gauge).toFixed(2)}px`,
    }, svg);
    const t = el("text", { x: LABEL_W / 2, y: y(s) + 5, class: `string-label${hl ? " hl" : ""}` }, svg);
    t.textContent = stringName(inst, s);
  }

  if (opts.labels)
    for (let s = 0; s < n; s++)
      for (let f = 0; f <= inst.frets; f++) {
        const t = el("text", { x: x(f), y: y(s) + 5, class: "cell-label" }, svg);
        t.textContent = label(pitchClass(inst, s, f), "sharp");
      }

  for (const m of opts.marks ?? []) {
    const c = el("circle", { cx: x(m.fret), cy: y(m.string), r: 11, class: `mark ${m.kind}${m.ring ? " ring" : ""}${m.locked ? " locked" : ""}` }, svg);
    if (opts.onMarkHover) {
      const hover = opts.onMarkHover;
      c.addEventListener("mouseenter", (ev) => hover(m, ev as MouseEvent));
      c.addEventListener("mousemove", (ev) => hover(m, ev as MouseEvent));
      c.addEventListener("mouseleave", (ev) => hover(null, ev as MouseEvent));
    }
    if (m.color) c.setAttribute("fill", m.color);
    if (m.label) {
      const title = el("title", {}, c);
      title.textContent = m.label;
    }
  }

  if (opts.onFretClick) {
    const click = opts.onFretClick;
    for (let s = 0; s < n; s++)
      for (let f = 0; f <= inst.frets; f++) {
        const left = f === 0 ? LABEL_W : nutX + cellW * (f - 1);
        const r = el("rect", {
          x: left, y: y(s) - SPACING / 2, width: f === 0 ? NUT_W : cellW, height: SPACING, class: "hit",
        }, svg);
        r.addEventListener("mousedown", (e) => {
          e.preventDefault(); // keeps the answer fast; so blur the focused control ourselves
          (document.activeElement as HTMLElement | null)?.blur?.();
          click(s, f);
        });
      }
  }
  return svg;
}
