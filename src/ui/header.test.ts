// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AudioInput } from "../audio/input";
import { tone } from "../audio/test-signals";
import { unlockOrder } from "../core/cards";
import { GUITAR_6_STD } from "../core/instrument";
import { type AppState, defaultState } from "../core/store";
import { sessionPage } from "./session";

const flush = () => new Promise((r) => setTimeout(r, 0));
const key = (k: string, target: EventTarget = window) => target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
let frames: ((t: number) => void)[] = [];
let signal: Float32Array = new Float32Array(2048);
let clock = 0;
const tick = () => {
  clock = Math.max(clock + 16, performance.now());
  frames.shift()?.(clock);
};

function fakeInput(): AudioInput {
  return {
    sampleRate: 48000, bufferSize: 2048, channels: 1, requestedChannels: 32, deviceId: "helix", deviceLabel: "Line 6 Helix",
    filters: {}, baseLatency: null, outputLatency: null, read: (_c, out) => out.set(signal), onEnded: () => {}, close: vi.fn(),
  };
}

let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mount(patch: (s: AppState) => void = () => {}, mode: "learn" | "weak" = "learn") {
  frames = [];
  signal = new Float32Array(2048);
  clock = performance.now();
  const state = defaultState();
  patch(state);
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  const deps = { openInput: vi.fn(async () => fakeInput()), listInputs: vi.fn(async () => []), raf: (cb: (t: number) => void) => frames.push(cb), caf: vi.fn() };
  cleanup = sessionPage(mode, deps)(root, app);
  return { root, app };
}
const $ = (root: HTMLElement, sel: string) => root.querySelector<HTMLElement>(sel)!;
const guitarOn = (s: AppState) => {
  s.settings.answerInput = "guitar";
  s.settings.cardTypes = ["name2pos"];
};

describe("header row 1", () => {
  it("shows the chips for the active input", () => {
    let { root } = mount(guitarOn);
    expect($(root, "[data-chip-target]").textContent).toBe("Ziel 5 s");
    expect($(root, "[data-chip-auto]").textContent).toBe("Auto 1,5 / 4 s");
    cleanup?.();
    ({ root } = mount((s) => (s.settings.cardTypes = ["pos2name", "name2pos"])));
    expect($(root, "[data-chip-target]").textContent).toBe("Ziel 3 / 3 s");
    expect($(root, "[data-chip-auto]").textContent).toBe("Auto aus");
  });

  it("the settings button and a chip open the popover; outside click and Esc close it; Esc does not end the session", () => {
    const { root } = mount();
    const pop = $(root, "[data-settings]");
    const btn = $(root, "[data-settings-btn]");
    expect(pop.hidden).toBe(true);
    btn.click();
    expect(pop.hidden).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    document.body.click();
    expect(pop.hidden).toBe(true);
    $(root, "[data-chip-target]").click();
    expect(pop.hidden).toBe(false);
    key(" "); // start a question
    key("Escape");
    expect(pop.hidden).toBe(true);
    expect($(root, "[data-stage]").textContent).not.toContain("zum Starten"); // still running
  });

  it("values changed in the popover keep the old rules and refresh the chips", () => {
    const { root, app } = mount((s) => (s.settings.cardTypes = ["name2pos"]));
    const el = root.querySelector<HTMLInputElement>("[data-settings] [data-target='name2pos']")!;
    el.value = "99";
    el.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.targetMs.name2pos).toBe(30_000); // clamped as before
    expect($(root, "[data-chip-target]").textContent).toBe("Ziel 30 s");
    const ok = root.querySelector<HTMLInputElement>("[data-settings] [data-auto-ok]")!;
    const on = root.querySelector<HTMLInputElement>("[data-settings] [data-autonext]")!;
    on.checked = true;
    on.dispatchEvent(new Event("change", { bubbles: true }));
    ok.value = "2";
    ok.dispatchEvent(new Event("change", { bubbles: true }));
    expect($(root, "[data-chip-auto]").textContent).toBe("Auto 2 / 1,5 s");
  });

  it("weak spots: the count sits in the popover", () => {
    const { root, app } = mount(() => {}, "weak");
    const n = root.querySelector<HTMLInputElement>("[data-settings] [data-weakn]")!;
    n.value = "20";
    n.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.weakN).toBe(20);
  });

  it("typing digits into a popover field during a pos2name question records no answer", () => {
    const { root, app } = mount((s) => (s.settings.cardTypes = ["pos2name"]));
    key(" ");
    $(root, "[data-settings-btn]").click();
    const field = root.querySelector<HTMLInputElement>("[data-settings] [data-auto-ok]")!;
    field.focus();
    for (const k of ["c", "1", "d"]) key(k, field);
    expect(Object.values(app.state.cards).flatMap((c) => c.attempts)).toHaveLength(0);
  });

  it("the old loose fields and the status line are gone from the page", () => {
    const { root } = mount();
    expect(root.querySelector(".bar")).toBeNull();
    expect(root.querySelector("[data-guitar-status]")).toBeNull();
    expect(root.querySelector("[data-settings-btn] svg")).not.toBeNull();
  });
});

describe("meter row", () => {
  it("is there without guitar but invisible, keeping its place", () => {
    const { root } = mount();
    const row = $(root, "[data-meter]");
    expect(row.classList.contains("is-off")).toBe(true);
    expect(row.hidden).toBe(false);
  });

  it("moving the gate saves settings.input.gateDb and applies to the guitar answers at once", async () => {
    const order = unlockOrder(GUITAR_6_STD);
    const { root, app } = mount((s) => {
      guitarOn(s);
      s.unlocked[GUITAR_6_STD.id].name2pos = [order.findIndex((p) => p.string === 0 && p.fret === 5)];
    });
    expect($(root, "[data-meter]").classList.contains("is-off")).toBe(false);
    const handle = $(root, '[data-meter] [role="slider"]');
    key("End", handle); // gate to −10 dB
    expect(app.state.settings.input.gateDb).toBe(-10);
    expect(app.save).toHaveBeenCalled();
    expect($(root, "[data-gate-label]").textContent).toBe("Gate −10 dB");
    key(" ");
    await flush();
    await flush();
    for (let i = 0; i < 22; i++) tick(); // warm-up
    signal = tone(110).map((v) => v * 0.1); // about −23 dB: under the gate
    for (let i = 0; i < 14; i++) tick();
    expect(Object.values(app.state.cards).flatMap((c) => c.attempts)).toHaveLength(0);
  });

  it("the tuner shows A₂ and is green within ±5 cents, grey outside", async () => {
    const { root } = mount(guitarOn);
    key(" ");
    await flush();
    await flush();
    signal = tone(110);
    for (let i = 0; i < 6; i++) tick();
    expect($(root, "[data-tuner-note]").textContent).toBe("A₂");
    expect($(root, "[data-tuner-mark]").hasAttribute("data-tuned")).toBe(true);
    expect($(root, "[data-tuner-cents]").textContent).toMatch(/^[+−]?[01] ct$/); // YIN is good to about ±1 cent here
    signal = tone(110 * 2 ** (20 / 1200)); // +20 cents
    for (let i = 0; i < 6; i++) tick();
    expect($(root, "[data-tuner-mark]").hasAttribute("data-tuned")).toBe(false);
    expect($(root, "[data-tuner-cents]").textContent).toMatch(/^\+(19|20|21) ct$/);
  });
});

describe("header review fixes", () => {
  it("the tuner keeps the note through a re-pluck and smooths the cents", async () => {
    const { root } = mount(guitarOn);
    key(" ");
    await flush();
    await flush();
    signal = tone(110).map((v) => v * 0.045); // ringing, ≈ −30 dB
    for (let i = 0; i < 6; i++) tick();
    signal = tone(110); // a re-pluck 27 dB louder: the tracker restarts its 3 frames
    tick();
    expect($(root, "[data-tuner-note]").textContent).toBe("A₂");
    for (let i = 0; i < 6; i++) tick();
    signal = tone(110 * 2 ** (20 / 1200));
    tick(); // one frame at +20 cents
    expect(Number($(root, "[data-tuner-cents]").textContent!.replace("−", "-").replace(" ct", ""))).toBeLessThan(15);
  });

  it("the settings button style does not leak to other icon buttons", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/styles.css", "utf8");
    expect(css.match(/^\.icon-btn \{/gm)).toHaveLength(1);
  });
});

describe("cleanup round", () => {
  it("the unlock state sits in the card-type list, not as a cut-off text in the header", () => {
    const { root } = mount((s) => (s.settings.cardTypes = ["pos2name", "name2pos", "zone"]));
    expect(root.querySelector("[data-progress]")).toBeNull();
    const labels = [...root.querySelectorAll("[data-types] .multi-pop label")].map((l) => l.textContent!.replace(/\s+/g, " ").trim());
    expect(labels[0]).toMatch(/^Bild → Name \(\d+\/78\)/);
    expect(labels[1]).toMatch(/^Text → Name \(\d+\/78\)/);
    expect(labels[2]).toMatch(/^Name → Bild \(\d+\/72\)/);
    expect(labels[3]).toMatch(/^Zone \(\d+\/60\)/);
  });

  it("the counts follow an unlock", () => {
    const { root, app } = mount((s) => (s.settings.cardTypes = ["pos2name"]));
    const before = root.querySelector("[data-types] .multi-pop label")!.textContent!;
    app.state.unlocked[GUITAR_6_STD.id].pos2name = unlockOrder(GUITAR_6_STD).map((_, i) => i);
    root.querySelector<HTMLInputElement>("[data-settings] [data-target='pos2name']")!.dispatchEvent(new Event("change", { bubbles: true }));
    const after = root.querySelector("[data-types] .multi-pop label")!.textContent!;
    expect(after).toContain("(78/78)");
    expect(after).not.toBe(before);
  });

  it("the card-type list and the settings close each other", () => {
    const { root } = mount();
    const picker = $(root, "[data-types] .multi-pop");
    const pop = $(root, "[data-settings]");
    $(root, "[data-types] .multi-btn").click();
    expect(picker.hidden).toBe(false);
    $(root, "[data-settings-btn]").click();
    expect(pop.hidden).toBe(false);
    expect(picker.hidden).toBe(true);
    $(root, "[data-types] .multi-btn").click();
    expect(picker.hidden).toBe(false);
    expect(pop.hidden).toBe(true);
  });

  it("a field in the settings keeps the focus after a change", () => {
    const { root } = mount();
    $(root, "[data-settings-btn]").click();
    const field = root.querySelector<HTMLInputElement>("[data-settings] [data-auto-ok]")!;
    field.focus();
    field.value = "2";
    field.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.activeElement).toBe(field);
  });

  it("the gate set on the test page is the one Karten shows (shared setting)", async () => {
    const { createGuitarTestPage } = await import("./guitar-test");
    const state = defaultState();
    const app = { state, save: vi.fn(() => true) };
    const tp = document.createElement("div");
    document.body.replaceChildren(tp);
    const stop = createGuitarTestPage({ openInput: vi.fn(), listInputs: vi.fn(async () => []), raf: () => 0, caf: () => {} })(tp, app) as () => void;
    tp.querySelector<HTMLElement>('[data-gate-row] [role="slider"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    stop();
    state.settings.answerInput = "guitar";
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = sessionPage("learn", { openInput: vi.fn(), listInputs: vi.fn(async () => []), raf: () => 0, caf: () => {} })(root, app);
    expect(root.querySelector('[data-meter] [role="slider"]')!.getAttribute("aria-valuenow")).toBe("-10");
  });
});
