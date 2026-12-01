import { buildCards, cardIdFor, type CardKind, type Direction, START_COUNT, textCardId, unlockOrder } from "./cards";
import type { Instrument } from "./instrument";

/** Indices into unlockOrder(inst), sorted ascending. */
export type Unlocked = Record<Direction, number[]>;

export function initialUnlocked(inst: Instrument): Unlocked {
  const start = [...Array(START_COUNT(inst)).keys()];
  return { pos2name: start, name2pos: [...start] };
}

export function unlockedCardIds(inst: Instrument, dir: Direction, idx: number[]): Set<string> {
  const order = unlockOrder(inst);
  return new Set(idx.map((i) => cardIdFor(inst, dir, order[i])));
}

export function tryUnlock(
  inst: Instrument,
  dir: Direction,
  idx: number[],
  seated: (cardId: string) => boolean,
): number[] {
  const ids = unlockedCardIds(inst, dir, idx);
  if (![...ids].every(seated)) return idx;
  const order = unlockOrder(inst);
  const have = new Set(idx);
  for (let i = 0; i < order.length; i++) {
    if (have.has(i)) continue;
    have.add(i);
    if (!ids.has(cardIdFor(inst, dir, order[i]))) break; // a new card arrived
  }
  return [...have].sort((a, b) => a - b);
}

/** Call only when the target time of `dir` was lowered. */
export function lockOnTargetDrop(
  inst: Instrument,
  dir: Direction,
  idx: number[],
  seatedAtNew: (cardId: string) => boolean,
): number[] {
  const order = unlockOrder(inst);
  const start = START_COUNT(inst);
  return idx.filter((i) => i < start || seatedAtNew(cardIdFor(inst, dir, order[i])));
}

/**
 * A target time of `dir` changed. Lower: lock what no longer sits and remember it in `lockedByDrop`.
 * Raise: give back remembered positions that sit at the new value. Keyboard and guitar targets share one memory.
 */
export function applyTargetChange(
  inst: Instrument,
  dir: Direction,
  idx: number[],
  lockedByDrop: Set<number>,
  change: "lower" | "raise",
  seatedAtNew: (cardId: string) => boolean,
): number[] {
  if (change === "lower") {
    const kept = lockOnTargetDrop(inst, dir, idx, seatedAtNew);
    for (const i of idx) if (!kept.includes(i)) lockedByDrop.add(i);
    return kept;
  }
  const order = unlockOrder(inst);
  const back = [...lockedByDrop].filter((i) => seatedAtNew(cardIdFor(inst, dir, order[i])));
  for (const i of back) lockedByDrop.delete(i);
  return [...new Set([...idx, ...back])].sort((a, b) => a - b);
}

/** Area cards follow name→position progress: a zone (or a whole note) is free once every position in it is free there. */
export function unlockedZoneIds(inst: Instrument, name2posIdx: number[], kind: "zone" | "allnote" = "zone"): Set<string> {
  const order = unlockOrder(inst);
  const free = new Set(name2posIdx.map((i) => `${order[i].string}:${order[i].fret}`));
  return new Set(
    buildCards(inst)
      .filter((c) => c.dir === kind && c.positions.every((p) => free.has(`${p.string}:${p.fret}`)))
      .map((c) => c.id),
  );
}

/** Unlocked card ids of any kind: zones follow name → position, text → name follows position → name. */
export function unlockedIdsFor(inst: Instrument, kind: CardKind, u: Unlocked): Set<string> {
  if (kind === "zone" || kind === "allnote") return unlockedZoneIds(inst, u.name2pos, kind);
  if (kind === "text2name") {
    const order = unlockOrder(inst);
    return new Set(u.pos2name.map((i) => textCardId(inst, order[i])));
  }
  return unlockedCardIds(inst, kind, u[kind]);
}
