// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultState, parseImport, type AppState } from "../core/store";
import { createDrillPage } from "./drill";
import { homePage } from "./home";
import { showNotice } from "./notice";
import { practicePage } from "./progress";
import { sessionPage } from "./session";
import { applyTheme } from "./theme";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  delete document.documentElement.dataset.theme;
});

describe("drill without audio", () => {
  it("says so instead of doing nothing", () => {
    const state = defaultState();
    state.settings.drill.step = 2;
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = createDrillPage(() => { throw new Error("NotAllowedError"); })(root, { state, save: vi.fn(() => true) });
    key(" ");
    expect(root.querySelector("[data-status]")!.textContent).toContain("Kein Ton");
    key(" "); // still not running, no crash
    expect(root.querySelector("[data-status]")!.textContent).toContain("Kein Ton");
  });
});

describe("theme", () => {
  it("defaults to system and survives import", () => {
    expect(defaultState().settings.theme).toBe("system");
    const s = parseImport(JSON.stringify({ version: 2, settings: { theme: "light" }, unlocked: {}, cards: {} })) as AppState;
    expect(s.settings.theme).toBe("light");
    const bad = parseImport(JSON.stringify({ version: 2, settings: { theme: "pink" }, unlocked: {}, cards: {} })) as AppState;
    expect(bad.settings.theme).toBe("system");
  });
  it("applyTheme sets or clears data-theme on the root", () => {
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    applyTheme("system");
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
  it("the home page switches the design and saves", () => {
    const state = defaultState();
    const save = vi.fn(() => true);
    const root = document.createElement("div");
    cleanup = homePage(root, { state, save });
    const sel = root.querySelector<HTMLSelectElement>("[data-theme-pick]")!;
    sel.value = "dark";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(state.settings.theme).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(save).toHaveBeenCalled();
  });
});

describe("unknown is not zero", () => {
  it("cards never answered show – instead of 0,00 and ?", () => {
    const state = defaultState();
    state.settings.cardTypes = ["pos2name"];
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = sessionPage("learn")(root, { state, save: vi.fn(() => true) });
    key(" ");
    key("c");
    const evalText = root.querySelector("[data-eval]")!.textContent!;
    expect(evalText).not.toContain("0,00");
    expect(evalText).not.toMatch(/·\s*\?/);
  });
});

describe("empty practice log", () => {
  it("offers one action", () => {
    const root = document.createElement("div");
    practicePage(root, { state: defaultState(), save: vi.fn(() => true) });
    const a = root.querySelector<HTMLAnchorElement>(".empty-state a.primary")!;
    expect(a.getAttribute("href")).toBe("#/karten");
  });
});

describe("headings", () => {
  it("session evaluation uses h2 under the page h1", () => {
    const state = defaultState();
    state.settings.cardTypes = ["pos2name"];
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    cleanup = sessionPage("learn")(root, { state, save: vi.fn(() => true) });
    key(" ");
    key("c");
    expect(root.querySelector("[data-eval] h3")).toBeNull();
    expect(root.querySelector("[data-eval] h2")).not.toBeNull();
  });
  it("home has exactly one h1", () => {
    const root = document.createElement("div");
    cleanup = homePage(root, { state: defaultState(), save: vi.fn(() => true) });
    expect(root.querySelectorAll("h1")).toHaveLength(1);
  });
});

describe("icons instead of characters", () => {
  it("mode cards, picker and result line use svg icons", () => {
    const root = document.createElement("div");
    cleanup = homePage(root, { state: defaultState(), save: vi.fn(() => true) });
    expect(root.querySelector(".tool-go svg")).not.toBeNull();
    expect(root.querySelector(".tool-go")!.textContent).not.toContain("→");
    cleanup?.();
    const state = defaultState();
    state.settings.cardTypes = ["pos2name"];
    const s = document.createElement("div");
    document.body.replaceChildren(s);
    cleanup = sessionPage("learn")(s, { state, save: vi.fn(() => true) });
    expect(s.querySelector(".multi-btn svg")).not.toBeNull();
    expect(s.querySelector(".multi-btn")!.textContent).not.toContain("▾");
    key(" ");
    key("c");
    expect(s.querySelector("[data-stats] svg")).not.toBeNull();
    expect(s.querySelector("[data-stats]")!.textContent).not.toMatch(/[✓✗]/);
  });
});

describe("notice", () => {
  it("shows a short status message and hides it again", () => {
    vi.useFakeTimers();
    showNotice("Stand aus einem anderen Tab übernommen");
    const n = document.querySelector<HTMLElement>("[data-notice]")!;
    expect(n.textContent).toContain("anderen Tab");
    expect(n.hidden).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(n.hidden).toBe(true);
  });
});
