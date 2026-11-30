import { centsOff, midiFromHz, rmsDb, yin } from "./pitch";

export const GATE_DB = -50;
export const STABLE_FRAMES = 3;
export const ONSET_JUMP_DB = 12;
export const ONSET_TIMEOUT_MS = 1000;
/** Analyser windows overlap, so a pluck rises over a few frames: compare with the lowest level this far back. */
export const ONSET_LOOKBACK_MS = 60;
/** Rising over the gate counts again only after the level fell this far under it (a decaying note wobbles). */
export const GATE_HYSTERESIS_DB = 6;
/** No second pluck this soon after one: the rest of the same attack. */
export const REFRACTORY_MS = 80;

/** fresh: true only in the frame the stable note appears; onset: true only in the frame of a pluck. */
export type NoteFrame = {
  db: number; hz: number | null; cents: number | null; stable: number | null; detectionMs: number | null; fresh: boolean; onset: boolean;
};

/**
 * Turns analyser frames into a note: silent below the gate, stable after STABLE_FRAMES equal notes,
 * and the time from a pluck (a jump in level) to the stable note.
 */
export class NoteTracker {
  private prevDb = -Infinity;
  private started = false; // the first frame has no level before it: never a pluck
  private onsetAt: number | null = null;
  private last: number | null = null;
  private count = 0;
  private wasAbove = false; // the previous frame was over the gate
  private armed = true; // the level was clearly under the gate since the last pluck
  private recent: { t: number; db: number }[] = []; // levels of the last ONSET_LOOKBACK_MS
  private lastOnset = -Infinity;

  constructor(private sampleRate: number, private gate = GATE_DB) {}

  get gateDb(): number {
    return this.gate;
  }

  /** A new gate applies from the next frame; moving it under a ringing note is no pluck. */
  setGate(db: number): void {
    this.gate = db;
    this.wasAbove = this.prevDb >= db;
    this.armed = this.prevDb < db - GATE_HYSTERESIS_DB;
  }

  reset(): void {
    this.prevDb = -Infinity;
    this.started = false;
    this.wasAbove = false;
    this.armed = true;
    this.recent = [];
    this.lastOnset = -Infinity;
    this.onsetAt = null;
    this.last = null;
    this.count = 0;
  }

  frame(buf: Float32Array, tMs: number): NoteFrame {
    const db = rmsDb(buf);
    const loud = db >= this.gate;
    const first = !this.started;
    this.started = true;
    this.recent = this.recent.filter((r) => tMs - r.t < ONSET_LOOKBACK_MS);
    const floor = this.recent.length ? Math.min(...this.recent.map((r) => r.db)) : this.prevDb;
    // a pluck: the signal comes up over the gate (after it was clearly under it), or rises 12 dB within the
    // look-back while a string still sounds over it; never in the first frame or right after another pluck
    const onset = !first && loud && tMs - this.lastOnset >= REFRACTORY_MS
      && ((!this.wasAbove && this.armed) || db - floor >= ONSET_JUMP_DB);
    if (onset) {
      this.lastOnset = tMs;
      this.armed = false;
      this.recent = [];
    }
    if (db < this.gate - GATE_HYSTERESIS_DB) this.armed = true;
    this.recent.push({ t: tMs, db });
    if (onset) {
      this.onsetAt = tMs; // a new pluck: measure again, even for the same note // a new pluck: measure again, even for the same note
      this.last = null;
      this.count = 0;
    }
    this.prevDb = db;
    this.wasAbove = loud;
    if (this.onsetAt !== null && tMs - this.onsetAt > ONSET_TIMEOUT_MS) this.onsetAt = null;

    const p = loud ? yin(buf, this.sampleRate) : null;
    const midi = p ? Math.round(midiFromHz(p.hz)) : null;
    if (midi !== null && midi === this.last) this.count++;
    else {
      this.last = midi;
      this.count = midi === null ? 0 : 1;
    }
    const stable = this.count >= STABLE_FRAMES ? this.last : null;
    let detectionMs: number | null = null;
    if (stable !== null && this.count === STABLE_FRAMES && this.onsetAt !== null) {
      detectionMs = tMs - this.onsetAt;
      this.onsetAt = null;
    }
    return { db, hz: p?.hz ?? null, cents: p ? centsOff(p.hz) : null, stable, detectionMs, fresh: stable !== null && this.count === STABLE_FRAMES, onset };
  }
}
