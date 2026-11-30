import { GATE_DB, type NoteFrame, NoteTracker } from "./note-tracker";

/** A played answer: the MIDI note and the moment of its pluck. */
export type GuitarAnswer = { midi: number; tMs: number };

/** A freshly opened input may deliver silence first and then a string that already sounds: not a pluck. */
export const WARMUP_MS = 300;
/** After a pluck the right note may settle a little after a brushed neighbour string. */
export const WINDOW_MS = 150;

/**
 * Turns tracker frames into answers for a question shown at `shownAt`. Only a pluck (over the gate) answers;
 * a note that changes without one (a decaying string jumping to its octave, a string ringing along) never does.
 * After a pluck a window of WINDOW_MS opens: a stable note the page accepts answers at once, otherwise the first
 * stable note of the window answers when it closes (or as soon as one settles after it). The time is the pluck.
 */
export class GuitarAnswers {
  private tracker: NoteTracker;
  private warmupMs: number;
  private shownAt: number | null = null;
  private accepts: (midi: number) => boolean = () => false;
  private firstAt: number | null = null;
  private win: { at: number; first: number | null } | null = null;

  constructor(sampleRate: number, opts: { warmupMs?: number; gateDb?: number } = {}) {
    this.tracker = new NoteTracker(sampleRate, opts.gateDb ?? GATE_DB);
    this.warmupMs = opts.warmupMs ?? WARMUP_MS;
  }

  setGate(db: number): void {
    this.tracker.setGate(db);
  }

  /** A new question (or, with the same shownAt, a narrower check after a zone find). */
  arm(shownAt: number, accepts: (midi: number) => boolean = () => false): void {
    if (shownAt !== this.shownAt) this.win = null;
    this.shownAt = shownAt;
    this.accepts = accepts;
  }

  disarm(): void {
    this.shownAt = null;
    this.win = null;
  }

  frame(buf: Float32Array, tMs: number): { note: NoteFrame; answer: GuitarAnswer | null } {
    const note = this.tracker.frame(buf, tMs);
    this.firstAt ??= tMs;
    if (this.shownAt === null) return { note, answer: null };
    if (note.onset) this.win = tMs >= this.shownAt && tMs >= this.firstAt + this.warmupMs ? { at: tMs, first: null } : null;
    const w = this.win;
    if (!w) return { note, answer: null };
    if (note.fresh && note.stable !== null) {
      if (this.accepts(note.stable)) {
        this.win = null;
        return { note, answer: { midi: note.stable, tMs: w.at } };
      }
      w.first ??= note.stable;
    }
    if (w.first !== null && tMs >= w.at + WINDOW_MS) {
      this.win = null;
      return { note, answer: { midi: w.first, tMs: w.at } };
    }
    return { note, answer: null };
  }
}
