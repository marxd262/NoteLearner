import { type Instrument, isNatural, pitchClass } from "./instrument";

export type Direction = "pos2name" | "name2pos";
/**
 * Everything that can be asked: the two directions, text → name (the position named in words, its own statistics,
 * unlocked with position → name) and zones ("all B in frets 3–6").
 */
export type CardKind = Direction | "text2name" | "zone" | "allnote";
export const CARD_KINDS: CardKind[] = ["pos2name", "text2name", "name2pos", "zone", "allnote"];
/** Kinds whose answer is a name: a guitar cannot give it. */
export const KEYBOARD_ONLY: CardKind[] = ["pos2name", "text2name"];
export type Position = { string: number; fret: number };
/** An area card: every place of a note in a range of frets — a zone, or the whole neck up to fret 12 ("allnote", zone −1). */
export type ZoneCard = { id: string; dir: "zone" | "allnote"; pc: number; zone: number; from: number; to: number; positions: Position[] };
export const isArea = (c: Card | undefined): c is ZoneCard => c?.dir === "zone" || c?.dir === "allnote";
export type Card =
  | { id: string; dir: "pos2name"; string: number; fret: number; pc: number }
  | { id: string; dir: "text2name"; string: number; fret: number; pc: number }
  | { id: string; dir: "name2pos"; string: number; pc: number; frets: number[] }
  | ZoneCard;

/** Hand positions of four frets, overlapping by one, so one zone is what a hand covers without shifting. */
export const ZONES: [number, number][] = [[0, 3], [3, 6], [5, 8], [7, 10], [9, 12]];

/** Time target of a card: zones get the name→position target once per position to find. */
export function targetFor(card: Card, targetMs: Record<Direction, number>): number {
  if (isArea(card)) return targetMs.name2pos * card.positions.length;
  return targetMs[card.dir === "text2name" ? "pos2name" : card.dir];
}

const ANCHOR_FRETS = [0, 5, 7, 12];

export function groupKey(string: number, pc: number): string {
  return `${string}:${pc}`;
}

export function cardGroup(card: Card): string {
  return isArea(card) ? `${card.dir}:${card.zone}:${card.pc}` : groupKey(card.string, card.pc);
}

export function cardIdFor(inst: Instrument, dir: Direction, pos: Position): string {
  return dir === "pos2name"
    ? `${inst.id}:pos2name:${pos.string}:${pos.fret}`
    : `${inst.id}:name2pos:${pos.string}:${pitchClass(inst, pos.string, pos.fret)}`;
}

export const textCardId = (inst: Instrument, pos: Position): string => `${inst.id}:text2name:${pos.string}:${pos.fret}`;

export function buildCards(inst: Instrument): Card[] {
  const cards: Card[] = [];
  inst.strings.forEach((_, string) => {
    const byPc = new Map<number, number[]>();
    for (let fret = 0; fret <= inst.frets; fret++) {
      const pc = pitchClass(inst, string, fret);
      cards.push({ id: cardIdFor(inst, "pos2name", { string, fret }), dir: "pos2name", string, fret, pc });
      cards.push({ id: textCardId(inst, { string, fret }), dir: "text2name", string, fret, pc });
      byPc.set(pc, [...(byPc.get(pc) ?? []), fret]);
    }
    for (const [pc, frets] of byPc)
      cards.push({ id: `${inst.id}:name2pos:${string}:${pc}`, dir: "name2pos", string, pc, frets });
  });
  ZONES.forEach(([from, to], zone) => {
    if (to > inst.frets) return;
    for (let pc = 0; pc < 12; pc++) {
      const positions: Position[] = [];
      inst.strings.forEach((_, string) => {
        for (let fret = from; fret <= to; fret++) if (pitchClass(inst, string, fret) === pc) positions.push({ string, fret });
      });
      if (positions.length) cards.push({ id: `${inst.id}:zone:${zone}:${pc}`, dir: "zone", pc, zone, from, to, positions });
    }
  });
  const top = Math.min(12, inst.frets); // all of a note: every place on frets 0–12
  for (let pc = 0; pc < 12; pc++) {
    const positions: Position[] = [];
    inst.strings.forEach((_, string) => {
      for (let fret = 0; fret <= top; fret++) if (pitchClass(inst, string, fret) === pc) positions.push({ string, fret });
    });
    cards.push({ id: `${inst.id}:allnote:${pc}`, dir: "allnote", pc, zone: -1, from: 0, to: top, positions });
  }
  return cards;
}

/** Frets 0 and 12 on every string: always unlocked, never locked. */
export const START_COUNT = (inst: Instrument): number => 2 * inst.strings.length;

/** Order positions so the string jumps: avoid the last two strings, prefer big string distance, then low fret. */
function jump(items: Position[], recent: number[]): Position[] {
  const left = [...items];
  const out: Position[] = [];
  while (left.length) {
    const last = recent[recent.length - 1];
    const tiers = [
      left.filter((p) => !recent.slice(-2).includes(p.string)),
      left.filter((p) => p.string !== last),
      left,
    ];
    const cands = tiers.find((t) => t.length)!;
    // Strings with many remaining positions go first, so the bucket doesn't end on one string.
    const remaining = (s: number) => left.filter((p) => p.string === s).length;
    cands.sort(
      (a, b) =>
        remaining(b.string) - remaining(a.string) ||
        (last === undefined ? 0 : Math.abs(b.string - last) - Math.abs(a.string - last)) ||
        a.fret - b.fret ||
        a.string - b.string,
    );
    const pick = cands[0];
    left.splice(left.indexOf(pick), 1);
    out.push(pick);
    recent.push(pick.string);
  }
  return out;
}

export function unlockOrder(inst: Instrument): Position[] {
  const n = inst.strings.length;
  const strings = [...Array(n).keys()];
  const start = [...strings.map((s) => ({ string: s, fret: 0 })), ...strings.map((s) => ({ string: s, fret: 12 }))];
  const recent = start.map((p) => p.string);

  const buckets: Position[][] = [
    strings.map((s) => ({ string: s, fret: 5 })),
    strings.map((s) => ({ string: s, fret: 7 })),
  ];
  const restByKey = new Map<string, Position[]>();
  for (const string of strings)
    for (let fret = 0; fret <= inst.frets; fret++) {
      if (ANCHOR_FRETS.includes(fret)) continue;
      const acc = isNatural(pitchClass(inst, string, fret)) ? 0 : 1;
      const dist = Math.min(...ANCHOR_FRETS.map((a) => Math.abs(fret - a)));
      const key = `${acc}:${String(dist).padStart(2, "0")}`;
      restByKey.set(key, [...(restByKey.get(key) ?? []), { string, fret }]);
    }
  for (const key of [...restByKey.keys()].sort()) buckets.push(restByKey.get(key)!);

  return [...start, ...buckets.flatMap((b) => jump(b, recent))];
}
