// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { defaultState } from "../core/store";
import { homePage } from "./home";
import { faviconHref, logoMark } from "./logo";
import { applyTheme } from "./theme";

describe("logo", () => {
  it("the mark is the given mono SVG in the current text colour", () => {
    const svg = logoMark(24);
    expect(svg).toContain('viewBox="0 0 16 16"');
    expect(svg).toContain('fill="currentColor"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('width="24"');
  });

  it("the start page shows the mark before the name", () => {
    const root = document.createElement("div");
    homePage(root, { state: defaultState(), save: vi.fn(() => true) });
    const h1 = root.querySelector("h1.wordmark")!;
    expect(h1.querySelector("svg.logo-mark")).not.toBeNull();
    expect(h1.textContent!.trim()).toBe("NoteLearner");
  });

  it("the favicon follows the design: system switches by media query, light and dark are fixed", () => {
    expect(decodeURIComponent(faviconHref("system"))).toMatch(/prefers-color-scheme: ?dark/);
    expect(decodeURIComponent(faviconHref("light"))).toContain("#2a6db3");
    expect(decodeURIComponent(faviconHref("light"))).not.toContain("#7cb6f2");
    expect(decodeURIComponent(faviconHref("dark"))).toContain("#7cb6f2");
  });

  it("applyTheme sets the favicon link", () => {
    document.head.innerHTML = "";
    applyTheme("dark");
    const link = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
    expect(decodeURIComponent(link.href)).toContain("#7cb6f2");
    applyTheme("system");
    expect(document.head.querySelectorAll('link[rel="icon"]')).toHaveLength(1);
    expect(decodeURIComponent(document.head.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href)).toContain("prefers-color-scheme");
  });

  it("index.html declares an icon, so the browser never requests /favicon.ico before the app sets the real one", () => {
    const head = readFileSync("index.html", "utf8").split("</head>")[0];
    expect(head).toMatch(/<link rel="icon"[^>]*href="data:/);
  });

  it("the app replaces the declared icon instead of adding a second one", () => {
    document.head.innerHTML = '<link rel="icon" href="data:,">';
    applyTheme("light");
    const links = document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]');
    expect(links).toHaveLength(1);
    expect(decodeURIComponent(links[0].href)).toContain("#2a6db3");
  });
});
