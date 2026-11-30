// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AudioInput, InputError } from "../audio/input";
import { tone } from "../audio/test-signals";
import { defaultState, normalizeState, type Settings } from "../core/store";
import { readFileSync } from "node:fs";
import { createGuitarTestPage, type GuitarDeps } from "./guitar-test";
import { sessionPage } from "./session";
import { setLocale } from "./i18n";

const flush = () => new Promise((r) => setTimeout(r, 0));
let frames: ((t: number) => void)[] = [];
const tick = (t: number) => frames.shift()?.(t);

function fakeInput(o: { channels?: number; ch?: number; buf?: Float32Array; label?: string; id?: string; sr?: number; size?: number } = {}) {
  let ended: (() => void) | undefined;
  const inp: AudioInput & { end(): void } = {
    sampleRate: o.sr ?? 48000,
    bufferSize: o.size ?? 2048,
    channels: o.channels ?? 2,
    requestedChannels: 32,
    deviceId: o.id ?? "dev-1",
    deviceLabel: o.label ?? "Line 6 Helix",
    filters: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    baseLatency: 0.01,
    outputLatency: null,
    read: (c, out) => out.set(c === (o.ch ?? 0) && o.buf ? o.buf : new Float32Array(out.length)),
    onEnded: (cb) => (ended = cb),
    close: vi.fn(),
    end: () => ended?.(),
  };
  return inp;
}

function deps(over: Partial<GuitarDeps> & { input?: AudioInput } = {}) {
  frames = [];
  return {
    openInput: vi.fn(async () => over.input ?? fakeInput()),
    listInputs: vi.fn(async () => [{ deviceId: "dev-1", label: "Line 6 Helix" }]),
    raf: vi.fn((cb: (t: number) => void) => frames.push(cb)),
    caf: vi.fn(),
    ...over,
  };
}

function mount(d: ReturnType<typeof deps>, patch: Partial<Settings> = {}) {
  const state = defaultState();
  Object.assign(state.settings, patch);
  const save = vi.fn(() => true);
  const root = document.createElement("div");
  const stop = createGuitarTestPage(d)(root, { state, save }) as () => void;
  return { root, state, save, stop };
}
const start = async (root: HTMLElement) => {
  root.querySelector<HTMLButtonElement>("[data-start]")!.click();
  await flush();
};

afterEach(() => setLocale({ lang: "de", naming: "en" }));

describe("guitar test page", () => {
  it("is the fourth progress tab", () => {
    const { root } = mount(deps());
    const hrefs = [...root.querySelectorAll("[data-tabs] a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["#/fortschritt", "#/fortschritt/zeit", "#/fortschritt/daten", "#/fortschritt/gitarre"]);
    expect(root.querySelector('[data-tabs] a[aria-current="page"]')!.textContent).toBe("Gitarre");
  });

  it("does not open the input before Start", () => {
    const d = deps();
    mount(d);
    expect(d.openInput).not.toHaveBeenCalled();
  });

  it("start: one level per channel; the tone on the chosen channel shows note, cents, open string and positions", async () => {
    const d = deps({ input: fakeInput({ channels: 8, ch: 6, buf: tone(110) }) });
    const { root } = mount(d, { input: { deviceId: null, deviceLabel: null, channel: 7, gateDb: -50 } });
    await start(root);
    for (const t of [0, 16, 32, 48]) tick(t);
    expect(root.querySelectorAll("[data-level]")).toHaveLength(8);
    expect(root.querySelector("[data-note]")!.innerHTML).toBe("A<sub>2</sub>");
    expect(root.querySelector("[data-cents]")!.textContent).toContain("0");
    expect(root.querySelector("[data-open][aria-current]")!.textContent).toBe("A");
    expect(root.querySelectorAll("[data-board] circle.mark.target")).toHaveLength(2);
    expect(root.querySelector("[data-needle]")!.hasAttribute("data-tuned")).toBe(true);
    expect(root.querySelector("[data-start]")!.textContent).toBe("Stoppen");
    expect(root.querySelector("[data-channels]")!.textContent).toContain("8");
    expect(root.querySelector("[data-status]")!.textContent).toBe(""); // the start hint is gone while running
    expect(root.querySelector("[data-filters]")!.textContent).not.toMatch(/[✓✗√]/); // icons, not characters
    expect(root.querySelectorAll("[data-filters] svg")).toHaveLength(3);
  });

  it("German naming shows H", async () => {
    setLocale({ lang: "de", naming: "de" });
    const d = deps({ input: fakeInput({ ch: 0, buf: tone(123.47) }) });
    const { root } = mount(d, { naming: "de" });
    await start(root);
    for (const t of [0, 16, 32, 48]) tick(t);
    expect(root.querySelector("[data-note]")!.innerHTML).toBe("H<sub>2</sub>");
  });

  it("the detection time is shown after a pluck", async () => {
    const quiet = new Float32Array(2048);
    let buf = quiet;
    const inp = fakeInput();
    inp.read = (_c, out) => out.set(buf);
    const { root } = mount(deps({ input: inp }));
    await start(root);
    tick(0);
    buf = tone(110);
    for (const t of [16, 32, 48]) tick(t);
    expect(root.querySelector("[data-detect]")!.textContent).toContain("32 ms");
  });

  it("changing the channel is saved in settings.input", async () => {
    const { root, state, save } = mount(deps({ input: fakeInput({ channels: 4 }) }));
    await start(root);
    const sel = root.querySelector<HTMLSelectElement>("[data-channel]")!;
    sel.value = "3";
    sel.dispatchEvent(new Event("change"));
    expect(state.settings.input.channel).toBe(3);
    expect(save).toHaveBeenCalled();
  });

  it("start saves the opened device", async () => {
    const { root, state } = mount(deps({ input: fakeInput({ id: "helix", label: "Line 6 Helix" }) }));
    await start(root);
    expect(state.settings.input).toMatchObject({ deviceId: "helix", deviceLabel: "Line 6 Helix" });
  });

  it("missing getUserMedia shows the unsupported text and keeps the board", async () => {
    const d = deps({ openInput: vi.fn(async () => Promise.reject(new InputError("unsupported", "x"))) });
    const { root } = mount(d);
    await start(root);
    expect(root.querySelector("[data-status]")!.textContent).toContain("Audio-Eingang");
    expect(root.querySelector("[data-board] svg.fretboard")).not.toBeNull();
    expect(root.querySelector("[data-start]")!.textContent).toBe("Starten");
  });

  it("cleanup closes the input and stops the frame loop", async () => {
    const inp = fakeInput();
    const d = deps({ input: inp });
    const { root, stop } = mount(d);
    await start(root);
    stop();
    expect(inp.close).toHaveBeenCalled();
    expect(d.caf).toHaveBeenCalled();
  });

  // Review Focus
  it("leaving before openInput resolves closes the late stream and renders nothing", async () => {
    let resolve!: (i: AudioInput) => void;
    const d = deps({ openInput: vi.fn(() => new Promise<AudioInput>((r) => (resolve = r))) });
    const { root, stop } = mount(d);
    root.querySelector<HTMLButtonElement>("[data-start]")!.click();
    stop();
    const inp = fakeInput();
    resolve(inp);
    await flush();
    expect(inp.close).toHaveBeenCalledTimes(1);
    expect(root.querySelectorAll("[data-level]")).toHaveLength(0);
    expect(d.raf).not.toHaveBeenCalled();
  });

  it("double click on Start opens one stream", async () => {
    const d = deps();
    const { root } = mount(d);
    const btn = root.querySelector<HTMLButtonElement>("[data-start]")!;
    btn.click();
    btn.click();
    await flush();
    expect(d.openInput).toHaveBeenCalledTimes(1);
  });

  it("a missing saved device falls back to the default device with a hint", async () => {
    const open = vi.fn(async (o: { deviceId: string | null }) => {
      if (o.deviceId === "old") throw new InputError("notFound", "gone");
      return fakeInput({ id: "new", label: "USB Interface" });
    });
    const { root, state } = mount(deps({ openInput: open }), { input: { deviceId: "old", deviceLabel: "Helix", channel: 1, gateDb: -50 } });
    await start(root);
    expect(open.mock.calls.map((c) => c[0])).toEqual([{ deviceId: "old" }, { deviceId: null }]);
    expect(root.querySelector("[data-status]")!.textContent).toContain("Helix");
    expect(state.settings.input.deviceId).toBe("new");
  });

  it("a saved channel above the received count falls back to 1 and is saved", async () => {
    const { root, state } = mount(deps({ input: fakeInput({ channels: 2 }) }), { input: { deviceId: null, deviceLabel: null, channel: 7, gateDb: -50 } });
    await start(root);
    expect(root.querySelector<HTMLSelectElement>("[data-channel]")!.value).toBe("1");
    expect(state.settings.input.channel).toBe(1);
  });

  it("device unplugged: stops, shows the text, no frame loop left", async () => {
    const inp = fakeInput();
    const d = deps({ input: inp });
    const { root } = mount(d);
    await start(root);
    inp.end();
    expect(root.querySelector("[data-status]")!.textContent).toContain("Gerät getrennt");
    expect(inp.close).toHaveBeenCalled();
    expect(d.caf).toHaveBeenCalled();
    expect(root.querySelector("[data-start]")!.textContent).toBe("Starten");
  });
});

describe("review fixes", () => {
  it("detects at 96 kHz with the buffer size of the input", async () => {
    const { root } = mount(deps({ input: fakeInput({ sr: 96000, size: 4096, buf: tone(110, { sr: 96000, n: 4096 }) }) }));
    await start(root);
    for (const t of [0, 16, 32, 48]) tick(t);
    expect(root.querySelector("[data-note]")!.innerHTML).toBe("A<sub>2</sub>");
  });

  it("a saved device whose id changed is found again by its name", async () => {
    const open = vi.fn(async (o: { deviceId: string | null }) => {
      if (o.deviceId === "old") throw new InputError("notFound", "gone");
      return o.deviceId === "new" ? fakeInput({ id: "new", label: "Helix" }) : fakeInput({ id: "default", label: "Mic" });
    });
    const d = deps({ openInput: open, listInputs: vi.fn(async () => [{ deviceId: "default", label: "Mic" }, { deviceId: "new", label: "Helix" }]) });
    const { root, state } = mount(d, { input: { deviceId: "old", deviceLabel: "Helix", channel: 1, gateDb: -50 } });
    await start(root);
    await flush();
    expect(open.mock.calls.map((c) => c[0])).toEqual([{ deviceId: "old" }, { deviceId: null }, { deviceId: "new" }]);
    expect(state.settings.input).toMatchObject({ deviceId: "new", deviceLabel: "Helix" });
    expect(root.querySelector("[data-status]")!.textContent).not.toContain("fehlt");
  });

  it("no retry once the page was left", async () => {
    let reject!: (e: unknown) => void;
    const open = vi.fn(() => new Promise<AudioInput>((_, r) => (reject = r)));
    const { root, stop } = mount(deps({ openInput: open }), { input: { deviceId: "old", deviceLabel: "Helix", channel: 1, gateDb: -50 } });
    root.querySelector<HTMLButtonElement>("[data-start]")!.click();
    stop();
    reject(new InputError("notFound", "gone"));
    await flush();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("the report keeps what was measured after Stop and records an unplug", async () => {
    const writeText = vi.fn(async (_t: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const inp = fakeInput();
    const { root } = mount(deps({ input: inp }));
    await start(root);
    inp.end();
    root.querySelector<HTMLButtonElement>("[data-copy]")!.click();
    await flush();
    const txt = writeText.mock.calls[0][0];
    expect(txt).toContain("48000 Hz");
    expect(txt).toContain("Line 6 Helix");
    expect(txt).toMatch(/Letzter Fehler: .*ended/);
    vi.unstubAllGlobals();
  });

  it("re-plucking the same note keeps it on screen", async () => {
    let buf = tone(110);
    const inp = fakeInput();
    inp.read = (_c, out) => out.set(buf);
    const { root } = mount(deps({ input: inp }));
    await start(root);
    for (const t of [0, 16, 32, 48]) tick(t);
    buf = tone(110).map((v) => v * 0.05);
    tick(64);
    buf = tone(110);
    tick(80); // pluck: the tracker restarts its 3 frames
    expect(root.querySelector("[data-note]")!.innerHTML).toBe("A<sub>2</sub>");
    expect(root.querySelectorAll("[data-board] circle.mark.target")).toHaveLength(2);
  });
});

describe("settings.input", () => {
  it("defaults and normalisation", () => {
    expect(defaultState().settings.input).toEqual({ deviceId: null, deviceLabel: null, channel: 1, gateDb: -50 });
    const raw = JSON.parse(JSON.stringify(defaultState()));
    raw.settings.input = { deviceId: 5, deviceLabel: "Helix", channel: 99 };
    const s = normalizeState(raw) as { settings: Settings };
    expect(s.settings.input).toEqual({ deviceId: null, deviceLabel: "Helix", channel: 1, gateDb: -50 });
    raw.settings.input = { deviceId: "a", deviceLabel: null, channel: 7 };
    expect((normalizeState(raw) as { settings: Settings }).settings.input.channel).toBe(7);
  });
});

describe("gate on the test page", () => {
  it("a gate meter for the chosen channel; under the gate no note is shown", async () => {
    const d = deps({ input: fakeInput({ channels: 2, ch: 1, buf: tone(110).map((v) => v * 0.1) }) }); // ≈ −23 dB on channel 2
    const { root } = mount(d, { input: { deviceId: null, deviceLabel: null, channel: 2, gateDb: -10 } });
    await start(root);
    for (const t of [0, 16, 32, 48, 64]) tick(t);
    expect(root.querySelector('[data-gate-row] [role="slider"]')).not.toBeNull();
    expect(root.querySelector("[data-gate-row]")!.textContent).toContain("2");
    expect(root.querySelector("[data-note]")!.textContent).toBe("–");
  });

  it("moving the gate saves settings.input.gateDb, shows it and applies at once", async () => {
    const d = deps({ input: fakeInput({ ch: 0, buf: tone(110).map((v) => v * 0.1) }) });
    const { root, state, save } = mount(d, { input: { deviceId: null, deviceLabel: null, channel: 1, gateDb: -10 } });
    await start(root);
    const handle = root.querySelector<HTMLElement>('[data-gate-row] [role="slider"]')!;
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })); // −80 dB
    expect(state.settings.input.gateDb).toBe(-80);
    expect(save).toHaveBeenCalled();
    expect(root.querySelector("[data-gate-row]")!.textContent).toContain("−80 dB");
    for (const t of [0, 16, 32, 48, 64]) tick(t);
    expect(root.querySelector("[data-note]")!.innerHTML).toBe("A<sub>2</sub>");
  });

  it("the report names the gate", async () => {
    const writeText = vi.fn(async (_t: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const { root } = mount(deps(), { input: { deviceId: null, deviceLabel: null, channel: 1, gateDb: -42 } });
    root.querySelector<HTMLButtonElement>("[data-copy]")!.click();
    await flush();
    expect(writeText.mock.calls[0][0]).toContain("Gate: −42 dB");
    vi.unstubAllGlobals();
  });
});

describe("review fix: the test page follows the gate", () => {
  it("a note falling under a raised gate (but over the old -50 dB) is no longer shown", async () => {
    let buf = tone(110).map((v) => v * 0.7); // ≈ −6 dB
    const inp = fakeInput();
    inp.read = (_c, out) => out.set(buf);
    const { root } = mount(deps({ input: inp }), { input: { deviceId: null, deviceLabel: null, channel: 1, gateDb: -30 } });
    await start(root);
    for (const t of [0, 16, 32, 48]) tick(t);
    expect(root.querySelector("[data-note]")!.innerHTML).toBe("A<sub>2</sub>");
    buf = tone(110).map((v) => v * 0.02); // ≈ −37 dB: under −30, over −50
    for (const t of [64, 80, 96]) tick(t);
    expect(root.querySelector("[data-note]")!.textContent).toBe("–");
  });
});

describe("cleanup round: test page", () => {
  it("after Stop the gate meter shows no level any more", async () => {
    const { root } = mount(deps({ input: fakeInput({ ch: 0, buf: tone(110) }) }));
    await start(root);
    for (const t of [0, 16, 32]) tick(t);
    expect(root.querySelector<HTMLElement>("[data-gate-row] .gmeter-fill")!.style.width).not.toBe("0%");
    root.querySelector<HTMLButtonElement>("[data-start]")!.click();
    expect(root.querySelector<HTMLElement>("[data-gate-row] .gmeter-fill")!.style.width).toBe("0%");
  });
});

describe("cleanup round: test page", () => {
  const status = (root: HTMLElement) => root.querySelector("[data-status]")!.textContent!;
  it("a filter still on is named in the status line, not only in a tooltip", async () => {
    const inp = fakeInput();
    inp.filters = { echoCancellation: true, noiseSuppression: false, autoGainControl: false };
    const { root } = mount(deps({ input: inp }));
    await start(root);
    expect(status(root)).toContain("nicht abgeschaltet");
  });

  it("after Stop the levels drop to zero and the status says how to go on", async () => {
    const { root } = mount(deps({ input: fakeInput({ buf: tone(110), ch: 0 }) }));
    await start(root);
    for (let i = 0; i < 3; i++) frames.shift()?.(i * 16);
    const fill = () => root.querySelector<HTMLElement>("[data-level] .gt-level-fill")!.style.width;
    expect(fill()).not.toBe("0%");
    root.querySelector<HTMLButtonElement>("[data-start]")!.click();
    expect(fill()).toBe("0%");
    expect(status(root)).toContain("Gestoppt");
  });

  it("the last device chosen while the permission is pending wins", async () => {
    const pending: ((v: AudioInput) => void)[] = [];
    const opened: (string | null)[] = [];
    const d = deps({
      openInput: vi.fn((o: { deviceId: string | null }) => {
        opened.push(o.deviceId);
        return new Promise<AudioInput>((r) => pending.push(r));
      }),
      listInputs: vi.fn(async () => [{ deviceId: "a", label: "A" }, { deviceId: "b", label: "B" }]),
    });
    const { root, state } = mount(d);
    await flush();
    root.querySelector<HTMLButtonElement>("[data-start]")!.click();
    const sel = root.querySelector<HTMLSelectElement>("[data-device]")!;
    sel.value = "b";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    pending.shift()!(fakeInput({ id: "a", label: "A" })); // the first request answers with the old device
    await flush();
    await flush();
    pending.shift()?.(fakeInput({ id: "b", label: "B" }));
    await flush();
    await flush();
    expect(opened.at(-1)).toBe("b");
    expect(state.settings.input.deviceId).toBe("b");
  });

  it("many channels keep readable, wrapping level bars", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/\.gt-levels \{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/\.gt-level-bar \{[^}]*min-width: (8|9|[1-9][0-9])px/);
  });

  it("Karten and the test page share one gate setting", async () => {
    const { root, state, stop } = mount(deps());
    root.querySelector<HTMLElement>('.gmeter [role="slider"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(state.settings.input.gateDb).toBe(-49);
    stop();
    const r2 = document.createElement("div");
    document.body.replaceChildren(r2);
    state.settings.answerInput = "guitar";
    const off = sessionPage("learn", deps())(r2, { state, save: vi.fn(() => true) });
    expect(r2.querySelector('.gmeter [role="slider"]')!.getAttribute("aria-valuenow")).toBe("-49");
    off?.();
  });
});
