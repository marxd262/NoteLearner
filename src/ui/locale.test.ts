// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { homePage } from "./home";
import { setLocale } from "./i18n";
import { sessionPage } from "./session";

afterEach(() => setLocale({ lang: "de", naming: "en" }));

describe("language and note-name switch", () => {
  it("switching language re-renders home in English and saves", () => {
    const state = defaultState();
    const app = { state, save: vi.fn(() => true) };
    const root = document.createElement("div");
    homePage(root, app);
    expect(root.textContent).toContain("Weiter lernen");
    const sel = root.querySelector<HTMLSelectElement>("[data-lang]")!;
    sel.value = "en";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(state.settings.lang).toBe("en");
    expect(app.save).toHaveBeenCalled();
    expect(root.textContent).toContain("Continue");
    expect(document.documentElement.lang).toBe("en");
  });
  it("switching note names to German shows H on the fretboard labels", () => {
    const state = defaultState();
    const root = document.createElement("div");
    homePage(root, { state, save: vi.fn(() => true) });
    const sel = root.querySelector<HTMLSelectElement>("[data-naming]")!;
    sel.value = "de";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(state.settings.naming).toBe("de");
    const labels = [...root.querySelectorAll("svg.fretboard text.string-label")].map((t) => t.textContent);
    expect(labels).toContain("H");
  });
  it("solfège: digit keys answer in the session", () => {
    setLocale({ lang: "de", naming: "solfege" });
    const state = defaultState();
    state.settings.cardTypes = ["pos2name"];
    const root = document.createElement("div");
    document.body.replaceChildren(root);
    const cleanup = sessionPage("learn")(root, { state, save: vi.fn(() => true) });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "3" }));
    expect(Object.values(state.cards).reduce((n, c) => n + c.attempts.length, 0)).toBe(1);
    expect([...root.querySelectorAll("[data-names] button")].map((b) => b.textContent)).toContain("Sol");
    cleanup?.();
  });
});
