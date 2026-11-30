// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AudioInput } from "../audio/input";
import { defaultState } from "../core/store";
import { buildReport, createGuitarTestPage } from "./guitar-test";

const flush = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => vi.unstubAllGlobals());

const data = {
  date: new Date("2026-12-01T10:00:00"),
  version: "1.0.0",
  userAgent: "UA",
  deviceLabel: "Line 6 Helix",
  requested: 32,
  channels: 8,
  channel: 7,
  filters: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
  sampleRate: 48000,
  baseLatency: 0.01,
  outputLatency: null,
  detections: [80, 90, 100],
  peaks: [-Infinity, -12.4],
  lastError: null,
  gateDb: -50,
};

describe("guitar report", () => {
  it("buildReport lists every field and uses – for missing values", () => {
    const txt = buildReport(data);
    expect(txt.split("\n")[0]).toBe("NoteLearner 1.0.0 – Gitarre-Test");
    for (const s of ["UA", "Line 6 Helix", "8 von 32", "Kanal 7", "48000 Hz", "10 ms", "Median 90 ms", "-12", "–"]) expect(txt).toContain(s);
    expect(txt).toContain("Echo aus, Rauschen aus, Pegelautomatik an");
  });

  it("before a start the report still has every line", () => {
    const txt = buildReport({ ...data, deviceLabel: null, requested: null, channels: null, filters: null, sampleRate: null, baseLatency: null, detections: [], peaks: [] });
    expect(txt.split("\n")).toHaveLength(buildReport(data).split("\n").length);
    expect(txt).not.toContain("NaN");
    expect(txt).not.toContain("undefined");
  });

  function mountPage() {
    const root = document.createElement("div");
    const input = { channels: 2, requestedChannels: 32, sampleRate: 48000, deviceId: "d", deviceLabel: "Line 6 Helix", filters: {}, baseLatency: null, outputLatency: null, read: () => {}, onEnded: () => {}, close: vi.fn() } as unknown as AudioInput;
    createGuitarTestPage({ openInput: async () => input, listInputs: async () => [], raf: () => 1, caf: () => {} })(root, { state: defaultState(), save: vi.fn(() => true) });
    return root;
  }

  it("copy writes to the clipboard and shows Kopiert", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText }, userAgent: "TestUA" });
    const root = mountPage();
    root.querySelector<HTMLButtonElement>("[data-start]")!.click();
    await flush();
    root.querySelector<HTMLButtonElement>("[data-copy]")!.click();
    await flush();
    expect(writeText.mock.calls[0][0]).toContain("NoteLearner");
    expect(writeText.mock.calls[0][0]).toContain("Line 6 Helix");
    expect(root.querySelector("[data-copy]")!.textContent).toBe("Kopiert");
  });

  it("without a clipboard the report textarea appears with the text", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async () => Promise.reject(new Error("no")) }, userAgent: "TestUA" });
    const root = mountPage();
    root.querySelector<HTMLButtonElement>("[data-copy]")!.click();
    await flush();
    const area = root.querySelector<HTMLTextAreaElement>("[data-report]")!;
    expect(area.hidden).toBe(false);
    expect(area.value).toContain("TestUA");
  });
});
