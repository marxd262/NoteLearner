/**
 * Step 1 without a metronome: the app follows the player string by string. A right note moves on, a wrong one
 * stays; a pass without a wrong note is clean, and `target` clean passes in a row are "reached".
 */
export class FollowSequence {
  private pos = 0;
  private faulty = false;
  private streak = 0;

  constructor(private strings: number[], private target: number) {}

  current(): number {
    return this.strings[this.pos];
  }

  /** Position in the pass (a string can come twice in one pass). */
  index(): number {
    return this.pos;
  }

  play(ok: boolean): { advanced: boolean; cycleDone: boolean; clean: boolean; streak: number; reached: boolean } {
    if (!ok) {
      this.faulty = true;
      return { advanced: false, cycleDone: false, clean: false, streak: this.streak, reached: false };
    }
    this.pos++;
    if (this.pos < this.strings.length) return { advanced: true, cycleDone: false, clean: false, streak: this.streak, reached: false };
    const clean = !this.faulty;
    this.streak = clean ? this.streak + 1 : 0;
    this.pos = 0;
    this.faulty = false;
    return { advanced: true, cycleDone: true, clean, streak: this.streak, reached: this.streak >= this.target };
  }

  /** A new order for the next pass (step 1 reshuffles); the pass in progress is dropped, the streak stays. */
  restart(strings: number[]): void {
    this.strings = strings;
    this.pos = 0;
    this.faulty = false;
  }
}
