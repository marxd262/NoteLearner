import { describe, expect, it } from "vitest";
import { FollowSequence } from "./follow";

describe("FollowSequence (step 1 without metronome)", () => {
  it("a right note moves on, a wrong one stays", () => {
    const f = new FollowSequence([5, 4, 3], 3);
    expect(f.current()).toBe(5);
    expect(f.play(false)).toMatchObject({ advanced: false, cycleDone: false });
    expect(f.current()).toBe(5);
    expect(f.play(true)).toMatchObject({ advanced: true, cycleDone: false });
    expect(f.current()).toBe(4);
  });

  it("a clean pass raises the streak, a pass with an error resets it", () => {
    const f = new FollowSequence([5, 4], 3);
    f.play(true);
    expect(f.play(true)).toMatchObject({ cycleDone: true, clean: true, streak: 1, reached: false });
    expect(f.current()).toBe(5); // the next pass starts again
    f.play(false);
    f.play(true);
    expect(f.play(true)).toMatchObject({ cycleDone: true, clean: false, streak: 0 });
  });

  it("after N clean passes it is reached", () => {
    const f = new FollowSequence([2], 2);
    expect(f.play(true)).toMatchObject({ streak: 1, reached: false });
    expect(f.play(true)).toMatchObject({ streak: 2, reached: true });
  });

  it("restart with a new order resets the position and keeps the streak", () => {
    const f = new FollowSequence([5, 4], 3);
    f.play(true);
    f.play(true);
    f.play(true);
    f.restart([1, 0]);
    expect(f.current()).toBe(1);
    f.play(true);
    expect(f.play(true)).toMatchObject({ streak: 2 });
  });
});
