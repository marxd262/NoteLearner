import { MIN_HZ } from "./pitch";

export type InputErrorKind = "denied" | "insecure" | "notFound" | "busy" | "unsupported" | "other";

export class InputError extends Error {
  constructor(public kind: InputErrorKind, message: string) {
    super(message);
  }
}

export type InputDevice = { deviceId: string; label: string };

export interface AudioInput {
  sampleRate: number;
  /** Samples per read: at least two periods of the lowest note, so it grows with the sample rate. */
  bufferSize: number;
  channels: number;
  requestedChannels: number;
  deviceId: string | null;
  deviceLabel: string;
  filters: { echoCancellation?: boolean; noiseSuppression?: boolean; autoGainControl?: boolean };
  baseLatency: number | null;
  outputLatency: number | null;
  /** Time-domain samples of one channel (0-based) into out (length bufferSize). */
  read(channel: number, out: Float32Array<ArrayBuffer>): void;
  onEnded(cb: () => void): void;
  close(): void;
}

const REQUESTED_CHANNELS = 32;
/** Some browsers report a filter as a mode string; only a real boolean says on/off. */
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
const MIN_BUFFER = 2048;
export const bufferSizeFor = (sampleRate: number) => Math.max(MIN_BUFFER, 2 ** Math.ceil(Math.log2((2 * sampleRate) / MIN_HZ)));

const KIND_OF: Record<string, InputErrorKind> = {
  NotAllowedError: "denied",
  SecurityError: "insecure",
  NotFoundError: "notFound",
  OverconstrainedError: "notFound",
  NotReadableError: "busy",
  AbortError: "busy",
};

export function classifyError(e: unknown): InputError {
  if (e instanceof InputError) return e;
  const name = (e as { name?: string })?.name ?? "";
  const message = (e as { message?: string })?.message ?? String(e);
  return new InputError(KIND_OF[name] ?? "other", message);
}

export async function listInputs(): Promise<InputDevice[]> {
  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  if (!md?.enumerateDevices) return [];
  return (await md.enumerateDevices()).filter((d) => d.kind === "audioinput").map((d) => ({ deviceId: d.deviceId, label: d.label }));
}

/** Opens the input with the browser's speech filters off and one analyser per channel. */
export async function openInput(opts: { deviceId: string | null }): Promise<AudioInput> {
  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  if (!md?.getUserMedia) throw new InputError(globalThis.isSecureContext === false ? "insecure" : "unsupported", "getUserMedia missing");
  const audio: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: { ideal: REQUESTED_CHANNELS },
  };
  if (opts.deviceId) audio.deviceId = { exact: opts.deviceId };
  let stream: MediaStream;
  try {
    stream = await md.getUserMedia({ audio });
  } catch (e) {
    throw classifyError(e);
  }
  let ctx: AudioContext | undefined;
  let track: MediaStreamTrack, settings: MediaTrackSettings, channels: number, size: number, analysers: AnalyserNode[];
  try {
    track = stream.getAudioTracks()[0];
    settings = track.getSettings();
    ctx = new AudioContext();
    void ctx.resume?.();
    const ac = ctx;
    const source = ac.createMediaStreamSource(stream);
    channels = Math.max(1, settings.channelCount ?? source.channelCount);
    size = bufferSizeFor(ac.sampleRate);
    const splitter = ac.createChannelSplitter(channels);
    source.connect(splitter);
    analysers = Array.from({ length: channels }, (_, i) => {
      const a = ac.createAnalyser();
      a.fftSize = size;
      splitter.connect(a, i); // not connected to the speakers: the guitar stays silent here
      return a;
    });
  } catch (e) {
    // the stream is already live: release it, or the browser keeps showing the microphone as in use
    for (const t of stream.getTracks()) t.stop();
    void ctx?.close().catch(() => {});
    throw classifyError(e);
  }
  const ac = ctx;
  // browsers may hold audio back until the user interacts: start it on the first press anywhere
  const wake = () => {
    void ac.resume?.();
    unwake();
  };
  const unwake = () => {
    if (typeof document === "undefined") return;
    document.removeEventListener("pointerdown", wake, true);
    document.removeEventListener("keydown", wake, true);
  };
  if (ac.state !== "running" && typeof document !== "undefined") {
    document.addEventListener("pointerdown", wake, true);
    document.addEventListener("keydown", wake, true);
  }
  let closed = false;
  return {
    sampleRate: ac.sampleRate,
    bufferSize: size,
    channels,
    requestedChannels: REQUESTED_CHANNELS,
    deviceId: settings.deviceId ?? opts.deviceId,
    deviceLabel: track.label,
    filters: { echoCancellation: bool(settings.echoCancellation), noiseSuppression: bool(settings.noiseSuppression), autoGainControl: bool(settings.autoGainControl) },
    baseLatency: ac.baseLatency ?? null,
    outputLatency: (ac as AudioContext & { outputLatency?: number }).outputLatency ?? null,
    read: (channel, out) => analysers[channel]?.getFloatTimeDomainData(out),
    onEnded: (cb) => track.addEventListener("ended", cb),
    close() {
      if (closed) return;
      closed = true;
      unwake();
      for (const t of stream.getTracks()) t.stop();
      void ac.close().catch(() => {});
    },
  };
}
