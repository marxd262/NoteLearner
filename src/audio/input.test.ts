// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyError, listInputs, openInput } from "./input";

type TrackSettings = { channelCount?: number; echoCancellation?: boolean; noiseSuppression?: boolean; autoGainControl?: boolean };

/** Installs a fake getUserMedia + AudioContext; returns the spies the tests look at. */
function stubMedia(settings: TrackSettings & { label: string; sampleRate?: number }) {
  const track = { label: settings.label, stop: vi.fn(), getSettings: () => settings, addEventListener: vi.fn() };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const gum = vi.fn(async (_c: MediaStreamConstraints) => stream);
  const ctx = {
    sampleRate: settings.sampleRate ?? 48000,
    baseLatency: 0.01,
    analysers: [] as { fftSize: number; getFloatTimeDomainData: ReturnType<typeof vi.fn> }[],
    close: vi.fn(async () => {}),
    createMediaStreamSource: () => ({ channelCount: settings.channelCount ?? 2, connect: vi.fn() }),
    createChannelSplitter: (n: number) => ({ numberOfOutputs: n, connect: vi.fn() }),
    createAnalyser() {
      const a = { fftSize: 0, getFloatTimeDomainData: vi.fn() };
      ctx.analysers.push(a);
      return a;
    },
  };
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: gum, enumerateDevices: async () => [] } });
  vi.stubGlobal("AudioContext", function () { return ctx; });
  return { gum, track, ctx };
}

afterEach(() => vi.unstubAllGlobals());

describe("openInput", () => {
  it("requests the guitar-friendly constraints", async () => {
    const { gum } = stubMedia({ channelCount: 8, label: "Line 6 Helix" });
    await openInput({ deviceId: "abc" });
    expect(gum.mock.calls[0][0]).toEqual({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 32 }, deviceId: { exact: "abc" } },
    });
  });

  it("without a device id no deviceId constraint is sent", async () => {
    const { gum } = stubMedia({ channelCount: 2, label: "x" });
    await openInput({ deviceId: null });
    expect(gum.mock.calls[0][0].audio).not.toHaveProperty("deviceId");
  });

  it("reports channels, label, filters, latency; read uses the channel's analyser; close stops once", async () => {
    const { track, ctx } = stubMedia({ channelCount: 8, label: "Line 6 Helix", echoCancellation: false });
    const inp = await openInput({ deviceId: null });
    expect([inp.channels, inp.requestedChannels, inp.deviceLabel, inp.baseLatency, inp.outputLatency]).toEqual([8, 32, "Line 6 Helix", 0.01, null]);
    expect(inp.filters.echoCancellation).toBe(false);
    expect(ctx.analysers).toHaveLength(8);
    expect(ctx.analysers[0].fftSize).toBe(2048);
    const out = new Float32Array(2048);
    inp.read(6, out);
    expect(ctx.analysers[6].getFloatTimeDomainData).toHaveBeenCalledWith(out);
    inp.close();
    inp.close();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it("the buffer holds two periods of the lowest note at any sample rate", async () => {
    stubMedia({ channelCount: 1, label: "x", sampleRate: 96000 });
    const inp = await openInput({ deviceId: null });
    expect(inp.bufferSize).toBe(4096);
    stubMedia({ channelCount: 1, label: "x", sampleRate: 48000 });
    expect((await openInput({ deviceId: null })).bufferSize).toBe(2048);
  });

  it("a failure after getUserMedia releases the microphone", async () => {
    const { track, ctx } = stubMedia({ channelCount: 64, label: "x" });
    (ctx as { createChannelSplitter: unknown }).createChannelSplitter = () => {
      throw new DOMException("too many", "IndexSizeError");
    };
    await expect(openInput({ deviceId: null })).rejects.toMatchObject({ kind: "other" });
    expect(track.stop).toHaveBeenCalled();
    expect(ctx.close).toHaveBeenCalled();
  });

  it("onEnded fires when the track ends", async () => {
    const { track } = stubMedia({ channelCount: 2, label: "x" });
    const inp = await openInput({ deviceId: null });
    const cb = vi.fn();
    inp.onEnded(cb);
    const [[event, handler]] = track.addEventListener.mock.calls;
    expect(event).toBe("ended");
    handler();
    expect(cb).toHaveBeenCalled();
  });

  it("missing getUserMedia → unsupported", async () => {
    vi.stubGlobal("navigator", {});
    await expect(openInput({ deviceId: null })).rejects.toMatchObject({ kind: "unsupported" });
  });

  it("getUserMedia errors are classified", async () => {
    stubMedia({ label: "x" });
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    await expect(openInput({ deviceId: null })).rejects.toMatchObject({ kind: "denied" });
  });
});

describe("classifyError", () => {
  it.each([
    ["NotAllowedError", "denied"],
    ["SecurityError", "insecure"],
    ["NotFoundError", "notFound"],
    ["OverconstrainedError", "notFound"],
    ["NotReadableError", "busy"],
    ["AbortError", "busy"],
    ["Weird", "other"],
  ])("%s → %s", (name, kind) => expect(classifyError(new DOMException("m", name)).kind).toBe(kind));
});

describe("listInputs", () => {
  it("keeps audio inputs only and survives a missing mediaDevices", async () => {
    vi.stubGlobal("navigator", {
      mediaDevices: {
        enumerateDevices: async () => [
          { kind: "audioinput", deviceId: "a", label: "Helix" },
          { kind: "videoinput", deviceId: "v", label: "Cam" },
          { kind: "audiooutput", deviceId: "o", label: "Out" },
        ],
      },
    });
    expect(await listInputs()).toEqual([{ deviceId: "a", label: "Helix" }]);
    vi.stubGlobal("navigator", {});
    expect(await listInputs()).toEqual([]);
  });
});

describe("a context the browser holds back until the user interacts", () => {
  it("resumes on the first pointer or key press, and stops listening when closed", async () => {
    const { ctx } = stubMedia({ channelCount: 1, label: "x" });
    const resume = vi.fn(async () => {});
    Object.assign(ctx, { state: "suspended", resume });
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const inp = await openInput({ deviceId: null });
    const wake = add.mock.calls.find(([type]) => type === "pointerdown")![1] as () => void;
    wake();
    expect(resume).toHaveBeenCalledTimes(2); // once on open, once on the press
    inp.close();
    expect(remove.mock.calls.some(([type, fn]) => type === "pointerdown" && fn === wake)).toBe(true);
  });
});
