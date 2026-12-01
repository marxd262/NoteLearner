import { renderNote } from "../audio/guitar-voice";

/** Plays the note of a place; only one at a time. */
export type Voice = {
  play(string: number, fret: number): void;
  /** Fades the running note out (nothing rings into the next question). */
  stop(): void;
  dispose(): void;
};

const FADE_S = 0.03; // a hard cut would click

/**
 * The context opens on the first note (browsers allow sound only after a user action); each place is rendered once
 * and cached. A new note fades the previous one out.
 */
export function createVoice(audio: () => AudioContext = () => new AudioContext()): Voice {
  let ctx: AudioContext | null = null;
  const cache = new Map<string, AudioBuffer>();
  let current: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  function stop() {
    if (!ctx || !current) return;
    const t = ctx.currentTime;
    current.gain.gain.setValueAtTime(current.gain.gain.value, t);
    current.gain.gain.linearRampToValueAtTime(0, t + FADE_S);
    current.src.stop(t + FADE_S);
    current = null;
  }

  let unavailable = false;
  function play(string: number, fret: number) {
    if (unavailable) return;
    try {
      ctx ??= audio();
    } catch {
      unavailable = true; // no Web Audio here: the answers work, they just stay silent
      return;
    }
    void ctx.resume?.();
    const key = `${string}:${fret}`;
    let buf = cache.get(key);
    if (!buf) {
      const data = renderNote(string, fret, ctx.sampleRate);
      buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.copyToChannel(data, 0);
      cache.set(key, buf);
    }
    stop();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    src.connect(gain).connect(ctx.destination);
    src.start();
    current = { src, gain };
  }

  return {
    play,
    stop,
    dispose() {
      stop();
      void ctx?.close();
      ctx = null;
    },
  };
}
