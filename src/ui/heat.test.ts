// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { GUITAR_6_STD } from "../core/instrument";
import { defaultState } from "../core/store";
import { cardPopupHtml } from "./heat";
import { progressPage } from "./progress";

describe("cardPopupHtml", () => {
  it("name → position: says which other fret the same card covers", () => {
    expect(cardPopupHtml(GUITAR_6_STD, "name2pos", { string: 0, fret: 0 }, defaultState())).toContain("gilt auch für Bund 12");
    expect(cardPopupHtml(GUITAR_6_STD, "name2pos", { string: 0, fret: 12 }, defaultState())).toContain("gilt auch für Bund 0");
    expect(cardPopupHtml(GUITAR_6_STD, "name2pos", { string: 0, fret: 5 }, defaultState())).not.toContain("gilt auch");
    expect(cardPopupHtml(GUITAR_6_STD, "pos2name", { string: 0, fret: 0 }, defaultState())).not.toContain("gilt auch"); // one card per dot
  });
  it("handles a card without attempts", () => {
    const html = cardPopupHtml(GUITAR_6_STD, "pos2name", { string: 0, fret: 3 }, defaultState());
    expect(html).toContain("noch keine Versuche");
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("NaN");
  });
  it("shows stats and two charts with attempts", () => {
    const st = defaultState();
    st.cards["gtr6-std:pos2name:0:3"] = {
      attempts: [{ ts: 0, ms: 1500, correct: true }, { ts: 1, ms: 900, correct: false }], total: 2, wrong: 1, firstSeen: 0,
    };
    const html = cardPopupHtml(GUITAR_6_STD, "pos2name", { string: 0, fret: 3 }, st);
    expect(html.match(/<svg/g)).toHaveLength(2);
    expect(html).toContain("Sicherheit");
    expect(html).toContain("Versuche: 2");
    expect(html).toContain("G"); // string 0 fret 3
    expect(html).not.toContain("NaN");
  });
});

describe("progress hover popup", () => {
  it("shows on mouseenter and hides on mouseleave", () => {
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    progressPage(root, { state: defaultState(), save: vi.fn(() => true) });
    const mark = root.querySelector("svg.fretboard circle.mark.heat")!;
    mark.dispatchEvent(new MouseEvent("mouseenter", { clientX: 10, clientY: 10 }));
    const pop = root.querySelector<HTMLElement>(".popup")!;
    expect(pop.hidden).toBe(false);
    expect(pop.textContent).toContain("Saite");
    mark.dispatchEvent(new MouseEvent("mouseleave"));
    expect(pop.hidden).toBe(true);
  });
});

describe("popupPos", () => {
  it("places the popup below-right of the mouse when it fits", async () => {
    const { popupPos } = await import("./heat");
    expect(popupPos(100, 100, 290, 260, 1200, 800)).toEqual({ left: 114, top: 114 });
  });
  it("flips above the mouse near the bottom and clamps to the viewport", async () => {
    const { popupPos } = await import("./heat");
    expect(popupPos(100, 600, 290, 260, 1200, 768)).toEqual({ left: 114, top: 326 });
    expect(popupPos(1100, 100, 290, 260, 1200, 800).left).toBe(1200 - 290 - 4);
    expect(popupPos(10, 100, 290, 260, 200, 800).left).toBe(0);
    expect(popupPos(100, 100, 290, 900, 1200, 800).top).toBe(0);
  });
});

describe("popup details", () => {
  it("counts all attempts and errors, also for migrated cards with a short history", () => {
    const st = defaultState();
    st.cards["gtr6-std:pos2name:0:3"] = {
      attempts: [{ ts: 0, ms: 1500, correct: true }, { ts: 1, ms: 900, correct: false }], total: 57, wrong: 6, firstSeen: 0,
    };
    const html = cardPopupHtml(GUITAR_6_STD, "pos2name", { string: 0, fret: 3 }, st);
    expect(html).toContain("Versuche: 57");
    expect(html).toContain("Fehler 11 %");
  });
  it("renders the popup once per mark, not on every mouse move", async () => {
    const { attachPopup } = await import("./heat");
    const host = document.createElement("div");
    const pop = attachPopup(host);
    const render = vi.fn(() => "<b>x</b>");
    const ev = new MouseEvent("mousemove", { clientX: 5, clientY: 5 });
    pop.show(ev, "k1", render);
    pop.show(ev, "k1", render);
    pop.show(ev, "k1", render);
    expect(render).toHaveBeenCalledTimes(1);
    pop.show(ev, "k2", render);
    expect(render).toHaveBeenCalledTimes(2);
  });
});

describe("zone table on the progress page", () => {
  it("shows 12 notes × 5 zones, coloured, with a popup per zone", () => {
    const st = defaultState();
    st.cards["gtr6-std:zone:1:11"] = { attempts: [{ ts: 0, ms: 4000, correct: true }], total: 1, wrong: 0, firstSeen: 0 };
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    progressPage(root, { state: st, save: vi.fn(() => true) });
    const cells = root.querySelectorAll<HTMLElement>("[data-zones] [data-zone-card]");
    expect(cells).toHaveLength(60);
    const b36 = root.querySelector<HTMLElement>("[data-zone-card='gtr6-std:zone:1:11']")!;
    b36.dispatchEvent(new MouseEvent("mouseenter", { clientX: 5, clientY: 5 }));
    const pop = root.querySelector<HTMLElement>(".popup")!;
    expect(pop.hidden).toBe(false);
    expect(pop.textContent).toContain("Bund 3–6");
    expect(pop.textContent).toContain("Versuche: 1");
  });
});
