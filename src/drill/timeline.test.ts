import { describe, expect, it } from "vitest";
import { seededRng } from "../core/testutil";
import { DrillTimeline } from "./timeline";

const opts = { n: 6, order: "original" as const, autoCycles: 3 };

describe("DrillTimeline", () => {
  it("counts in 4 beats then plays; auto advances after 3 cycles", () => {
    const tl = new DrillTimeline({ ...opts, step: 2, auto: true, rng: seededRng(4) });
    expect([0, 1, 2, 3].map((i) => tl.beat(i).kind)).toEqual(["countin", "countin", "countin", "countin"]);
    expect(tl.beat(0)).toMatchObject({ accent: true });
    expect(tl.beat(4)).toMatchObject({ kind: "note", string: 0, accent: true, itemIndex: 0, cycle: 0 });
    expect(tl.beat(5)).toMatchObject({ accent: false });
    expect(tl.beat(4 + 30)).toMatchObject({ itemIndex: 1, cycle: 0, accent: true });
  });
  it("without auto repeats the item; jump switches at fromBeat", () => {
    const manual = new DrillTimeline({ ...opts, step: 2, auto: false, rng: seededRng(4) });
    expect(manual.beat(4 + 110)).toMatchObject({ itemIndex: 0 });
    manual.jump(1, 20);
    expect(manual.beat(20)).toMatchObject({ itemIndex: 1, accent: true, cycle: 0 });
    manual.jump(-1, 30);
    expect(manual.beat(30)).toMatchObject({ itemIndex: 0 });
  });
  it("step 4: second half carries note 2", () => {
    const p = new DrillTimeline({ ...opts, step: 4, auto: false, rng: seededRng(5) });
    const b = p.beat(4 + 6);
    expect(b.kind === "note" && b.note).toEqual(p.item(0).notes[1]);
  });
  it("step 5 always advances after one half pass and alternates direction", () => {
    const t5 = new DrillTimeline({ ...opts, step: 5, auto: false, rng: seededRng(6) });
    expect(t5.beat(4)).toMatchObject({ itemIndex: 0, string: 0 });
    expect(t5.beat(4 + 6)).toMatchObject({ itemIndex: 1, string: 5 });
  });
  it("round(i): the round of notes an item belongs to", () => {
    const tl = new DrillTimeline({ ...opts, step: 2, auto: false, rng: seededRng(9) });
    expect(tl.round(3)).toEqual({ start: 0, items: tl.itemList().slice(0, 7) });
    const second = tl.round(9);
    expect(second.start).toBe(7);
    expect(second.items).toEqual(tl.itemList().slice(7, 14));
    const t3 = new DrillTimeline({ ...opts, step: 3, auto: false, rng: seededRng(9) });
    expect(t3.round(10).start).toBe(10);
  });
  it("jumpTo: from that beat on the given item plays", () => {
    const tl = new DrillTimeline({ ...opts, step: 2, auto: false, rng: seededRng(4) });
    tl.beat(8);
    tl.jumpTo(5, 9);
    expect(tl.beat(9)).toMatchObject({ itemIndex: 5, accent: true, cycle: 0 });
  });
  it("continues past the end of the item list", () => {
    const tl = new DrillTimeline({ ...opts, step: 2, auto: true, autoCycles: 1, rng: seededRng(8) });
    expect(tl.beat(4 + 10 * 8)).toMatchObject({ itemIndex: 8, kind: "note" });
    expect(tl.item(8).notes).toHaveLength(1);
  });
  it("random order never repeats a string across cycles", () => {
    const tl = new DrillTimeline({ ...opts, order: "random", step: 3, auto: true, autoCycles: 2, rng: seededRng(9) });
    let prev = -1;
    for (let i = 4; i < 4 + 10 * 20; i++) {
      const b = tl.beat(i);
      if (b.kind !== "note") throw new Error("expected note");
      expect(b.string).not.toBe(prev);
      prev = b.string;
    }
  });
});

describe("resume", () => {
  it("can start at a given item with the same item list", () => {
    const first = new DrillTimeline({ ...opts, step: 2, auto: true, autoCycles: 1, rng: seededRng(11) });
    const items = [0, 1, 2, 3].map((i) => first.item(i));
    const again = new DrillTimeline({ ...opts, step: 2, auto: true, autoCycles: 1, rng: seededRng(99), items: first.itemList(), startItem: 2 });
    expect(again.beat(4)).toMatchObject({ itemIndex: 2, accent: true });
    expect((again.beat(4) as { note: unknown }).note).toEqual(items[2].notes[0]);
  });
});
