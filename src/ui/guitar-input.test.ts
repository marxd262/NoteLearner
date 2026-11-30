// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { AudioInput } from "../audio/input";
import { tone } from "../audio/test-signals";
import { defaultState } from "../core/store";
import { createGuitarInput } from "./guitar-input";

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  let signal: Float32Array = tone(110);
  const frames: ((t: number) => void)[] = [];
  const input: AudioInput = {
    sampleRate: 48000, bufferSize: 2048, channels: 1, requestedChannels: 32, deviceId: "h", deviceLabel: "Line 6 Helix",
    filters: {}, baseLatency: null, outputLatency: null, read: (_c, out) => out.set(signal), onEnded: () => {}, close: vi.fn(),
  };
  const deps = { openInput: vi.fn(async () => input), listInputs: vi.fn(async () => []), raf: vi.fn((cb: (t: number) => void) => frames.push(cb)), caf: vi.fn() };
  const app = { state: defaultState(), save: vi.fn(() => true) };
  const onState = vi.fn();
  const gi = createGuitarInput({ app, deps, isWanted: () => true, onAnswer: vi.fn(), onState });
  document.body.replaceChildren(gi.row);
  let clock = performance.now();
  const tick = () => frames.shift()?.((clock += 16));
  return { gi, input, deps, onState, tick, setSignal: (s: Float32Array) => (signal = s) };
}

describe("shared guitar input", () => {
  it("opens, shows device, level and tuner; then runs what was asked for", async () => {
    const { gi, tick, onState } = setup();
    const then = vi.fn();
    await gi.open(then);
    await flush();
    expect(then).toHaveBeenCalledTimes(1);
    expect(gi.isOpen()).toBe(true);
    expect(onState).toHaveBeenCalledWith("opened");
    for (let i = 0; i < 6; i++) tick();
    expect(gi.row.querySelector("[data-guitar-device]")!.textContent).toBe("Line 6 Helix");
    expect(gi.row.querySelector("[data-tuner-note]")!.textContent).toBe("A₂");
    expect(gi.row.querySelector("[data-signal]")!.hasAttribute("data-on")).toBe(true);
  });

  it("close stops the frame loop and the stream; dispose does the same", async () => {
    const { gi, input, deps } = setup();
    await gi.open();
    gi.close();
    expect(deps.caf).toHaveBeenCalled();
    expect(input.close).toHaveBeenCalledTimes(1);
    expect(gi.isOpen()).toBe(false);
    gi.dispose();
    expect(input.close).toHaveBeenCalledTimes(1);
  });

  it("setShown(false) keeps the row in place but invisible", () => {
    const { gi } = setup();
    gi.setShown(false);
    expect(gi.row.classList.contains("is-off")).toBe(true);
    expect(gi.row.hasAttribute("data-meter")).toBe(true);
  });
});
