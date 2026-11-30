import { describe, expect, it } from "vitest";
import { type GuitarAnswer, GuitarAnswers } from "./guitar-answers";
import { noise, tone } from "./test-signals";

const quiet = new Float32Array(2048);
const fresh = () => new GuitarAnswers(48000, { warmupMs: 0 });
/** Frames every 16 ms over [from, to]; returns the answers with the frame time they came out. */
function feed(ga: GuitarAnswers, buf: Float32Array, from: number, to: number): (GuitarAnswer & { at: number })[] {
  const out: (GuitarAnswer & { at: number })[] = [];
  for (let t = from; t <= to; t += 16) {
    const a = ga.frame(buf, t).answer;
    if (a) out.push({ ...a, at: t });
  }
  return out;
}

describe("only plucks answer; a window of 150 ms forgives a brushed neighbour string", () => {
  it("user case 1: a ringing A that flips to its octave does not answer the next question", () => {
    const ga = fresh();
    feed(ga, quiet, 0, 0);
    ga.arm(10, (m) => m === 45);
    expect(feed(ga, tone(110), 16, 64)).toHaveLength(1); // the answer to question 1
    ga.arm(80, (m) => m === 50); // next question: D on the A string
    expect(feed(ga, tone(220), 80, 400)).toEqual([]); // same level, the decay jumps to A3: no pluck, no answer
  });

  it("a re-pluck over a ringing string answers (12 dB jump)", () => {
    const ga = fresh();
    feed(ga, quiet, 0, 0);
    ga.arm(10);
    feed(ga, tone(110).map((v) => v * 0.05), 16, 64); // ≈ −29 dB
    ga.arm(80);
    const [a] = feed(ga, tone(146.83), 96, 400); // ≈ −3 dB: +26 dB
    expect(a).toMatchObject({ midi: 50, tMs: 96 });
  });

  it("user case 2: neighbour string first, the right note within 150 ms → the right note at the time of the pluck", () => {
    const ga = fresh();
    feed(ga, quiet, 0, 0);
    ga.arm(0, (m) => m === 50);
    const first = feed(ga, tone(110), 16, 48); // neighbour A2 becomes stable at 48
    const then = feed(ga, tone(146.83), 64, 96); // D3 stable at 96 ≤ 16 + 150
    expect([...first, ...then]).toEqual([{ midi: 50, tMs: 16, at: 96 }]);
  });

  it("only a wrong note in the window answers at the window end with that note", () => {
    const ga = fresh();
    feed(ga, quiet, 0, 0);
    ga.arm(0, (m) => m === 50);
    const got = feed(ga, tone(110), 16, 240);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ midi: 45, tMs: 16 });
    expect(got[0].at).toBeGreaterThanOrEqual(166);
  });

  it("no stable note in the window: the first stable note afterwards still belongs to that pluck", () => {
    const ga = fresh();
    feed(ga, quiet, 0, 0);
    ga.arm(0);
    feed(ga, noise().map((v) => v * 0.6), 16, 208); // a pluck that gives no clean pitch for longer than the window
    const [a] = feed(ga, tone(110), 224, 400);
    expect(a).toMatchObject({ midi: 45, tMs: 16 });
  });

  it("zone: arm with a new check keeps shownAt and the open window", () => {
    const ga = fresh();
    feed(ga, quiet, 0, 0);
    ga.arm(0, (m) => m === 45);
    feed(ga, tone(110), 16, 32);
    ga.arm(0, (m) => m === 57); // after a find the page narrows the check; same question
    const got = feed(ga, tone(110), 48, 240);
    expect(got).toEqual([expect.objectContaining({ midi: 45, tMs: 16 })]); // still answers for that pluck
  });
});
