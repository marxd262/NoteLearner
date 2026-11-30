import { NATURAL_PCS, noteLabel } from "../core/instrument";

export type Note = { pc: number; label: string; pref: "sharp" | "flat" }; // label: English spelling
export type DrillItem = { notes: Note[] }; // 1 note, step 4: 2 notes
export type StringOrder = "original" | "random";
export type DrillStep = 1 | 2 | 3 | 4 | 5;

const NATURALS: Note[] = NATURAL_PCS.map((pc) => ({ pc, label: noteLabel(pc, "sharp"), pref: "sharp" }));
const ACCIDENTALS: Note[] = [1, 3, 6, 8, 10].flatMap((pc) => [
  { pc, label: noteLabel(pc, "sharp"), pref: "sharp" as const },
  { pc, label: noteLabel(pc, "flat"), pref: "flat" as const },
]);

export function shuffle<T>(xs: T[], rng: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shuffled 0..n-1 whose first element is not `avoid`. */
function perm(n: number, rng: () => number, avoid?: number): number[] {
  const p = shuffle([...Array(n).keys()], rng);
  if (n > 1 && p[0] === avoid) {
    const j = 1 + Math.floor(rng() * (n - 1));
    [p[0], p[j]] = [p[j], p[0]];
  }
  return p;
}

/** Notes in one round of a step: every natural, every accidental, or 9 pairs. */
export const roundSize = (step: DrillStep): number => (step === 4 ? 9 : step === 3 ? ACCIDENTALS.length : NATURALS.length);

export function stepItems(step: DrillStep, rng: () => number, prev?: DrillItem): DrillItem[] {
  if (step === 4) {
    return Array.from({ length: roundSize(4) }, () => {
      const [a, b] = shuffle(NATURALS, rng);
      return { notes: [a, b] };
    });
  }
  const items = shuffle(step === 3 ? ACCIDENTALS : NATURALS, rng).map((n) => ({ notes: [n] }));
  const last = prev?.notes.at(-1)?.pc;
  if (items.length > 1 && items[0].notes[0].pc === last) items.push(items.shift()!); // no same note at the seam
  return items;
}

/** String indices (0 = lowest string) for one cycle of an item. */
export function cycleStrings(
  step: DrillStep,
  n: number,
  order: StringOrder,
  itemIndex: number,
  rng: () => number,
  prevString?: number,
): number[] {
  const down = [...Array(n).keys()]; // string 6 → 1
  const up = [...down].reverse();
  if (order === "original") {
    if (step === 4) return [...down, ...up];
    if (step === 5) return itemIndex % 2 === 0 ? down : up;
    return [...down, ...up.slice(1, -1)]; // back to 5: the next pass opens on 6
  }
  if (step === 5) return perm(n, rng, prevString);
  const first = perm(n, rng, prevString);
  if (step === 4) return [...first, ...perm(n, rng, first.at(-1))];
  const out = [...first]; // every string at least once, then n-2 more without direct repeats
  for (let i = 0; i < n - 2; i++) {
    const s = Math.floor(rng() * (n - 1));
    out.push(s >= out.at(-1)! ? s + 1 : s);
  }
  return out;
}
