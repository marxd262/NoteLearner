export type BeatResult = { beat: number; result: "right" | "wrong" | "none"; midi: number | null; offsetMs: number | null };

/** A wrong note is reported up to 150 ms after its pluck (the answer window), a right one ~45 ms after: wait that long. */
export const GRACE_MS = 250;

type Slot = { beat: number; at: number; spb: number; accepts: (midi: number) => boolean; answer: { midi: number; t: number } | null };

/**
 * Judges drill beats against plucks. Every beat owns the window [at − spb/2, at + spb/2); a pluck belongs to the
 * beat whose time is nearest (the later one on a tie, so windows are half-open), only the first pluck counts,
 * and a beat without a pluck is "none" once its window has closed and GRACE_MS have passed (a late answer for a
 * pluck inside the window still counts). Each beat keeps the tempo it was added with.
 */
export class BeatJudge {
  private slots: Slot[] = [];

  add(beat: number, atMs: number, spbMs: number, accepts: (midi: number) => boolean): void {
    this.slots.push({ beat, at: atMs, spb: spbMs, accepts, answer: null });
  }

  private slotAt(t: number, open: boolean): Slot | undefined {
    let best: Slot | undefined;
    for (const s of this.slots) {
      if (t < s.at - s.spb / 2 || t >= s.at + s.spb / 2 || (open && s.answer)) continue;
      if (!best || Math.abs(t - s.at) <= Math.abs(t - best.at)) best = s;
    }
    return best;
  }

  acceptsAt(tMs: number): (midi: number) => boolean {
    return this.slotAt(tMs, false)?.accepts ?? (() => false);
  }

  answer(midi: number, tMs: number): void {
    const s = this.slotAt(tMs, false);
    if (s && !s.answer) s.answer = { midi, t: tMs }; // only the first pluck counts; a second one in the window is ignored
  }

  poll(nowMs: number): BeatResult[] {
    const out: BeatResult[] = [];
    this.slots = this.slots.filter((s) => {
      if (s.answer) {
        out.push({ beat: s.beat, result: s.accepts(s.answer.midi) ? "right" : "wrong", midi: s.answer.midi, offsetMs: Math.round(s.answer.t - s.at) });
        return false;
      }
      if (nowMs >= s.at + s.spb / 2 + GRACE_MS) {
        out.push({ beat: s.beat, result: "none", midi: null, offsetMs: null });
        return false;
      }
      return true;
    });
    return out;
  }

  dropFrom(beat: number): void {
    this.slots = this.slots.filter((s) => s.beat < beat);
  }

  clear(): void {
    this.slots = [];
  }
}
