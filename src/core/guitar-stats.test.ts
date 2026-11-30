// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cardPopupHtml } from "../ui/heat";
import { lineChart } from "../ui/chart";
import { historySeries } from "./history";
import { GUITAR_6_STD } from "./instrument";
import { type CardStats, confidence, effectiveMs, emaSeries, recordAttempt, setGuitarScale } from "./stats";
import { defaultState } from "./store";

afterEach(() => setGuitarScale({ name2pos: 1, guitar: 1 }));

describe("guitar scale", () => {
  it("a guitar answer in 2.5 s at 5 s equals a keyboard answer in 1.5 s at 3 s", () => {
    setGuitarScale({ name2pos: 3000, guitar: 5000 });
    const g: CardStats = { attempts: [{ ts: 0, ms: 2500, correct: true, input: "guitar" }], total: 1, wrong: 0, firstSeen: 0 };
    const k: CardStats = { attempts: [{ ts: 0, ms: 1500, correct: true }], total: 1, wrong: 0, firstSeen: 0 };
    expect(confidence(g, 3000)).toBeCloseTo(confidence(k, 3000), 6);
  });

  it("a wrong guitar answer counts at least twice the target after scaling", () => {
    setGuitarScale({ name2pos: 3000, guitar: 5000 });
    expect(emaSeries({ attempts: [{ ts: 0, ms: 1000, correct: false, input: "guitar" }], total: 1, wrong: 1, firstSeen: 0 }, 3000)[0]).toBe(6000);
  });

  it("changing the guitar target re-reads history; keyboard attempts are untouched", () => {
    setGuitarScale({ name2pos: 3000, guitar: 3000 });
    expect(effectiveMs({ ts: 0, ms: 2500, correct: true, input: "guitar" })).toBe(2500);
    setGuitarScale({ name2pos: 3000, guitar: 6000 });
    expect(effectiveMs({ ts: 0, ms: 2500, correct: true, input: "guitar" })).toBe(1250);
    expect(effectiveMs({ ts: 0, ms: 2500, correct: true })).toBe(2500);
  });

  it("MAX_MS applies to the real time", () => {
    setGuitarScale({ name2pos: 3000, guitar: 10000 });
    expect(recordAttempt(undefined, { ts: 0, ms: 61_000, correct: true, input: "guitar" })).toBeUndefined();
  });
});

describe("history and popup", () => {
  it("history marks played and corrected points with the effective time", () => {
    setGuitarScale({ name2pos: 3000, guitar: 6000 });
    const s: CardStats = { attempts: [{ ts: 0, ms: 900, correct: true }, { ts: 1, ms: 2000, correct: true, input: "guitar", corrected: true }], total: 2, wrong: 0, firstSeen: 0 };
    const h = historySeries(s, 3000);
    expect(h.map((p) => [p.ms, p.guitar, p.corrected])).toEqual([[900, false, false], [1000, true, true]]);
  });

  it("the chart draws diamonds and rings where asked", () => {
    const svg = lineChart([1, 2], { ref: 1, fmt: String, title: "t", shape: ["dot", "diamond"], ring: [false, true] });
    expect(svg.match(/<circle[^>]*class="pt"/g)).toHaveLength(1);
    expect(svg).toContain('<path class="pt diamond"');
    expect(svg).toContain('class="ring"');
  });

  it("the popup counts played attempts", () => {
    const st = defaultState();
    st.cards["gtr6-std:name2pos:0:9"] = {
      attempts: [{ ts: 0, ms: 900, correct: true }, { ts: 1, ms: 2000, correct: true, input: "guitar" }],
      total: 2, wrong: 0, firstSeen: 0,
    };
    const html = cardPopupHtml(GUITAR_6_STD, "name2pos", { string: 0, fret: 5 }, st);
    expect(html).toContain("Versuche: 2 (1 gespielt)");
    expect(html).toContain("diamond");
  });
});
