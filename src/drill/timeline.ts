import { cycleStrings, type DrillItem, type DrillStep, type Note, roundSize, stepItems, type StringOrder } from "./sequence";

export type Beat =
  | { kind: "countin"; accent: boolean }
  | { kind: "note"; note: Note; string: number; accent: boolean; itemIndex: number; cycle: number };

export const COUNT_IN = 4;

type Opts = {
  step: 2 | 3 | 4 | 5; n: number; order: StringOrder; auto: boolean; autoCycles: number; rng: () => number;
  items?: DrillItem[]; // resume with an existing order instead of a new shuffle
  startItem?: number;
};

/** Maps beat index → what to play. Beats are generated lazily and cached; jump() rewrites the future. */
export class DrillTimeline {
  private items: DrillItem[] = [];
  private beats: Beat[] = [];
  private itemIndex = 0;
  private cycle = 0;
  private strings: number[] | null = null;
  private pos = 0;
  private lastString: number | undefined;

  constructor(private opts: Opts) {
    this.items = [...(opts.items ?? [])];
    this.itemIndex = opts.startItem ?? 0;
  }

  /** Auto-advance for beats generated from now on (the drill hands it back when guitar judging ends). */
  setAuto(on: boolean): void {
    this.opts.auto = on;
  }

  /** The order generated so far, for previews and resuming. */
  itemList(): DrillItem[] {
    return this.items;
  }

  item(i: number): DrillItem {
    while (this.items.length <= i) this.items.push(...stepItems(this.opts.step as DrillStep, this.opts.rng, this.items.at(-1)));
    return this.items[i];
  }

  beat(i: number): Beat {
    while (this.beats.length <= i) this.beats.push(this.generate());
    return this.beats[i];
  }

  /** The round (one shuffled set of the step) that item i belongs to. */
  round(i: number): { start: number; items: DrillItem[] } {
    const size = roundSize(this.opts.step as DrillStep);
    const start = i - (i % size);
    this.item(start + size - 1);
    return { start, items: this.items.slice(start, start + size) };
  }

  jump(delta: 1 | -1, fromBeat: number): void {
    if (fromBeat > 0) this.beat(fromBeat - 1);
    const last = this.beats[fromBeat - 1];
    this.jumpTo((last?.kind === "note" ? last.itemIndex : this.itemIndex) + delta, fromBeat);
  }

  /** From beat fromBeat on the given item plays, starting a new pass. */
  jumpTo(item: number, fromBeat: number): void {
    if (fromBeat > 0) this.beat(fromBeat - 1);
    this.beats.length = fromBeat;
    const last = this.beats.at(-1);
    this.lastString = last?.kind === "note" ? last.string : undefined;
    this.itemIndex = Math.max(0, item);
    this.cycle = 0;
    this.pos = 0;
    this.strings = null;
  }

  private generate(): Beat {
    if (this.beats.length < COUNT_IN) return { kind: "countin", accent: this.beats.length === 0 };
    const { step, n, order, auto, autoCycles, rng } = this.opts;
    this.strings ??= cycleStrings(step, n, order, this.itemIndex, rng, this.lastString);
    const item = this.item(this.itemIndex);
    const note = step === 4 && this.pos >= n ? item.notes[1] : item.notes[0];
    const string = this.strings[this.pos];
    const beat: Beat = { kind: "note", note, string, accent: this.pos === 0, itemIndex: this.itemIndex, cycle: this.cycle };
    this.lastString = string;
    if (++this.pos === this.strings.length) {
      this.pos = 0;
      this.strings = null;
      const perItem = step === 5 ? 1 : auto ? autoCycles : Infinity;
      if (++this.cycle >= perItem) {
        this.itemIndex++;
        this.cycle = 0;
      }
    }
    return beat;
  }
}
