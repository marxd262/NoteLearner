import { type Card, cardGroup } from "./cards";
import { type CardStats, confidence, daysSinceSeen, recentErrors } from "./stats";

export type StatsOf = (cardId: string) => CardStats | undefined;

const MAX_GAP = 4;

export function cardWeight(s: CardStats | undefined, targetMs: number, now: number): number {
  const base = Math.min(5, Math.max(0.2, 1 / Math.max(confidence(s, targetMs), 0.05)));
  return base * (1 + recentErrors(s)) * (1 + Math.min(daysSinceSeen(s, now) / 7, 2));
}

export function weakPool(cards: Card[], n: number, conf: (c: Card) => number): Card[] {
  return [...cards].sort((a, b) => conf(a) - conf(b)).slice(0, n);
}

export function gapFor(pool: Card[]): number {
  return Math.max(0, Math.min(MAX_GAP, new Set(pool.map(cardGroup)).size - 1));
}

export class Selector {
  private recent: string[] = [];
  private forced: { id: string; wait: number }[] = [];

  constructor(private rng: () => number = Math.random) {}

  next(pool: Card[], weight: (c: Card) => number, byId: (id: string) => Card | undefined): Card {
    for (let i = this.forced.findIndex((f) => f.wait <= 0); i >= 0; i = this.forced.findIndex((f) => f.wait <= 0)) {
      const card = byId(this.forced.splice(i, 1)[0].id);
      if (card) return card;
    }
    const gap = gapFor(pool);
    const blocked = new Set(gap ? this.recent.slice(-gap) : []);
    const pending = new Set(this.forced.map((f) => f.id));
    const last = this.recent.at(-1);
    const tiers = [
      pool.filter((c) => !blocked.has(cardGroup(c)) && !pending.has(c.id)),
      pool.filter((c) => cardGroup(c) !== last),
      pool,
    ];
    return this.pick(tiers.find((t) => t.length)!, weight);
  }

  report(card: Card, correct: boolean, gap: number): void {
    this.recent = [...this.recent, cardGroup(card)].slice(-MAX_GAP);
    for (const f of this.forced) f.wait--;
    if (!correct) this.forced.push({ id: card.id, wait: gap });
  }

  /** A corrected answer: right drops the forced repeat after the error, wrong sets one; nothing else is counted again. */
  revise(card: Card, correct: boolean, gap: number): void {
    const i = this.forced.findIndex((f) => f.id === card.id);
    if (correct && i >= 0) this.forced.splice(i, 1);
    else if (!correct && i < 0) this.forced.push({ id: card.id, wait: gap });
  }

  private pick(cands: Card[], weight: (c: Card) => number): Card {
    const ws = cands.map(weight);
    let r = this.rng() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < cands.length; i++) if ((r -= ws[i]) < 0) return cands[i];
    return cands[cands.length - 1];
  }
}
