// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { effectiveMs, setGuitarScale } from "../core/stats";
import { defaultState, exportJson } from "../core/store";
import { dataPage } from "./data";

const flush = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => {
  setGuitarScale({ name2pos: 1, guitar: 1 });
  vi.unstubAllGlobals();
});

describe("review fixes", () => {
  it("an import refreshes the guitar factor", async () => {
    setGuitarScale({ name2pos: 3000, guitar: 5000 });
    const backup = defaultState();
    backup.settings.targetMs = { pos2name: 3000, name2pos: 2000, guitar: 8000 };
    vi.stubGlobal("confirm", () => true);
    const root = document.createElement("div");
    dataPage(root, { state: defaultState(), save: vi.fn(() => true), replace: vi.fn(async () => true) });
    const input = root.querySelector<HTMLInputElement>("[data-import]")!;
    Object.defineProperty(input, "files", { value: [new File([exportJson(backup)], "b.json")] });
    input.dispatchEvent(new Event("change"));
    await flush();
    await flush();
    expect(effectiveMs({ ts: 0, ms: 8000, correct: true, input: "guitar" })).toBe(2000);
  });

  it("reduced motion keeps the auto-advance bar standing instead of hiding it", () => {
    expect(readFileSync("src/styles.css", "utf8")).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.autobar\[data-running\]\s*\{\s*animation:\s*none/);
  });
});
