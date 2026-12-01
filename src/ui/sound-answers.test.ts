// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { unlockOrder } from "../core/cards";
import { GUITAR_6_STD } from "../core/instrument";
import { type AppState, defaultState } from "../core/store";
import { sessionPage } from "./session";

const key = (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const order = unlockOrder(GUITAR_6_STD);
const idx = (s: number, f: number) => order.findIndex((p) => p.string === s && p.fret === f);
let cleanup: (() => void) | void;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
});

function mount(patch: (s: AppState) => void) {
  const state = defaultState();
  state.settings.answerInput = "keyboard";
  patch(state);
  const voice = { play: vi.fn(), stop: vi.fn(), dispose: vi.fn() };
  const app = { state, save: vi.fn(() => true) };
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  cleanup = sessionPage("learn", { voice })(root, app);
  return { root, app, voice };
}
/** Name → position, the only card: A on the low E string (fret 5). */
const onlyA = (s: AppState) => {
  s.settings.cardTypes = ["name2pos"];
  s.unlocked[GUITAR_6_STD.id].name2pos = [idx(0, 5)];
};
const click = (root: HTMLElement, s: number, f: number) => root.querySelectorAll("rect.hit")[s * 13 + f].dispatchEvent(new Event("mousedown"));

describe("sound on answers", () => {
  it("a click on the right place sounds that place", () => {
    const { root, voice } = mount(onlyA);
    key(" ");
    click(root, 0, 5);
    expect(voice.play.mock.calls).toEqual([[0, 5]]);
  });

  it("a wrong click sounds the clicked place, then the asked place after 0.4 s", () => {
    vi.useFakeTimers();
    const { root, voice } = mount(onlyA);
    key(" ");
    click(root, 0, 3);
    expect(voice.play.mock.calls).toEqual([[0, 3]]);
    vi.advanceTimersByTime(399);
    expect(voice.play).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(voice.play.mock.calls).toEqual([[0, 3], [0, 5]]);
  });

  it("a pending right note is cancelled when the next question comes", () => {
    vi.useFakeTimers();
    const { root, voice } = mount(onlyA);
    key(" ");
    click(root, 0, 3);
    voice.stop.mockClear();
    key(" "); // next question before the 0.4 s
    expect(voice.stop).toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(voice.play).toHaveBeenCalledTimes(1);
  });

  it("position→name and text→name sound the asked place after the answer", () => {
    for (const kind of ["pos2name", "text2name"] as const) {
      const { voice } = mount((s) => {
        s.settings.cardTypes = [kind];
        s.unlocked[GUITAR_6_STD.id].pos2name = [idx(0, 5)];
      });
      key(" ");
      expect(voice.play).not.toHaveBeenCalled();
      key("c"); // wrong (the place is A): still the asked place sounds
      expect(voice.play.mock.calls, kind).toEqual([[0, 5]]);
      cleanup?.();
      cleanup = undefined;
    }
  });

  it("zone clicks sound each registered place", () => {
    const { root, voice } = mount((s) => {
      s.settings.cardTypes = ["zone"];
      s.unlocked[GUITAR_6_STD.id].name2pos = [...order.keys()];
    });
    key(" ");
    const from = Number(/(\d+)\s*[–-]\s*(\d+)/.exec(root.querySelector("[data-stage]")!.textContent!)![1]);
    click(root, 0, from);
    expect(voice.play.mock.calls).toEqual([[0, from]]);
    click(root, 1, from);
    expect(voice.play.mock.calls.at(-1)).toEqual([1, from]);
  });

  it("nothing sounds with guitar input", () => {
    const { root, voice } = mount((s) => {
      onlyA(s);
      s.settings.answerInput = "guitar";
    });
    key(" ");
    click(root, 0, 5);
    expect(voice.play).not.toHaveBeenCalled();
  });

  it("switching to guitar stops the sound and keeps it silent", () => {
    vi.useFakeTimers();
    const { root, voice } = mount(onlyA);
    key(" ");
    click(root, 0, 3);
    root.querySelector<HTMLButtonElement>('[data-input-mode] button[data-mode="guitar"]')!.click();
    expect(voice.stop).toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(voice.play).toHaveBeenCalledTimes(1); // the pending right note is gone too
  });

  it("with the setting off nothing sounds; switching it off stops the note", () => {
    const off = mount((s) => {
      onlyA(s);
      s.settings.sound = false;
    });
    key(" ");
    click(off.root, 0, 5);
    expect(off.voice.play).not.toHaveBeenCalled();
    cleanup?.();
    cleanup = undefined;
    const { root, voice, app } = mount(onlyA);
    key(" ");
    click(root, 0, 5);
    const box = root.querySelector<HTMLInputElement>("[data-sound]")!;
    expect(box.checked).toBe(true);
    box.checked = false;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    expect(app.state.settings.sound).toBe(false);
    expect(voice.stop).toHaveBeenCalled();
  });

  it("pause, end and leaving stop the sound; leaving disposes the voice", () => {
    const { root, voice } = mount(onlyA);
    key(" ");
    voice.stop.mockClear();
    const t0 = performance.now();
    vi.spyOn(performance, "now").mockReturnValue(t0 + 1000); // past the Space bounce guard (400 ms)
    key(" "); // pause while asking
    expect(voice.stop).toHaveBeenCalled();
    voice.stop.mockClear();
    key("Escape"); // end
    expect(voice.stop).toHaveBeenCalled();
    void root;
    cleanup?.();
    cleanup = undefined;
    expect(voice.dispose).toHaveBeenCalled();
  });
});
