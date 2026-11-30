import { describe, expect, it } from "vitest";
import { NoteTracker } from "./note-tracker";
import { noise, tone } from "./test-signals";

const quiet = new Float32Array(2048);

describe("NoteTracker", () => {
  it("a note becomes stable on the 3rd equal frame, with the time since the onset", () => {
    const nt = new NoteTracker(48000);
    nt.frame(quiet, 0);
    expect(nt.frame(tone(110), 16).stable).toBeNull();
    nt.frame(tone(110), 32);
    const f3 = nt.frame(tone(110), 48);
    expect(f3.stable).toBe(45);
    expect(f3.detectionMs).toBe(32);
    expect(nt.frame(tone(110), 64).detectionMs).toBeNull();
  });

  it("below the gate nothing is shown", () => {
    const nt = new NoteTracker(48000);
    const f = nt.frame(tone(110).map((v) => v * 0.001), 0);
    expect(f.hz).toBeNull();
    expect(f.stable).toBeNull();
  });

  it("re-plucking the same note measures again", () => {
    const nt = new NoteTracker(48000);
    let t = 0;
    nt.frame(quiet, t);
    for (let i = 0; i < 4; i++) nt.frame(tone(110), (t += 16));
    nt.frame(tone(110).map((v) => v * 0.05), (t += 16));
    nt.frame(tone(110), (t += 16));
    nt.frame(tone(110), (t += 16));
    expect(nt.frame(tone(110), (t += 16)).detectionMs).toBe(32);
  });

  it("an onset without a stable note is dropped after 1000 ms", () => {
    const nt = new NoteTracker(48000);
    nt.frame(quiet, 0);
    for (let t = 16; t <= 1040; t += 16) nt.frame(noise(), t);
    nt.frame(tone(110), 1056);
    nt.frame(tone(110), 1072);
    const f = nt.frame(tone(110), 1088);
    expect(f.stable).toBe(45);
    expect(f.detectionMs).toBeNull();
  });
});
