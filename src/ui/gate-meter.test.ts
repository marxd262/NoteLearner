// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createGateMeter } from "./gate-meter";

function make(gateDb = -42) {
  const onGate = vi.fn();
  const m = createGateMeter({ gateDb, label: "Gate", levelLabel: "Pegel", onGate });
  document.body.replaceChildren(m.el);
  const track = m.el.querySelector<HTMLElement>(".gmeter-track")!;
  track.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 6, right: 600, bottom: 6, x: 0, y: 0, toJSON() {} });
  const handle = m.el.querySelector<HTMLElement>('[role="slider"]')!;
  return { m, onGate, track, handle };
}
const keydown = (el: HTMLElement, key: string, shiftKey = false) => el.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true }));

describe("gate meter", () => {
  it("arrow keys move the gate by 1 dB, shift by 6, clamped to -80…-10, and report done", () => {
    const { onGate, handle } = make(-42);
    keydown(handle, "ArrowRight");
    expect(onGate).toHaveBeenLastCalledWith(-41, true);
    keydown(handle, "ArrowLeft", true);
    expect(onGate).toHaveBeenLastCalledWith(-47, true);
    keydown(handle, "End");
    expect(onGate).toHaveBeenLastCalledWith(-10, true);
    keydown(handle, "ArrowRight");
    expect(onGate).toHaveBeenLastCalledWith(-10, true);
    keydown(handle, "Home");
    expect(onGate).toHaveBeenLastCalledWith(-80, true);
  });

  it("dragging maps x to dB on the −60…0 scale and reports live, then done", () => {
    const { onGate, track } = make(-42);
    track.dispatchEvent(new PointerEvent("pointerdown", { clientX: 300, bubbles: true, pointerId: 1 }));
    expect(onGate).toHaveBeenLastCalledWith(-30, false);
    track.dispatchEvent(new PointerEvent("pointermove", { clientX: 450, bubbles: true, pointerId: 1 }));
    expect(onGate).toHaveBeenLastCalledWith(-15, false);
    track.dispatchEvent(new PointerEvent("pointerup", { clientX: 450, bubbles: true, pointerId: 1 }));
    expect(onGate).toHaveBeenLastCalledWith(-15, true);
    track.dispatchEvent(new PointerEvent("pointermove", { clientX: 100, bubbles: true, pointerId: 1 }));
    expect(onGate).toHaveBeenCalledTimes(3); // no drag after release
  });

  it("aria: a slider with value, range and text '−42 dB'", () => {
    const { handle, m } = make(-42);
    expect(handle.getAttribute("aria-valuenow")).toBe("-42");
    expect(handle.getAttribute("aria-valuemin")).toBe("-80");
    expect(handle.getAttribute("aria-valuemax")).toBe("-10");
    expect(handle.getAttribute("aria-valuetext")).toBe("−42 dB");
    expect(handle.getAttribute("aria-label")).toBe("Gate");
    expect(handle.tabIndex).toBe(0);
    m.setGate(-30);
    expect(handle.getAttribute("aria-valuenow")).toBe("-30");
    expect(handle.style.left).toBe("50%");
  });

  it("setLevel sets the fill width; the part under the gate is marked via --g", () => {
    const { m } = make(-30); // gate at 50 %
    m.setLevel(-15); // level at 75 %
    const fill = m.el.querySelector<HTMLElement>(".gmeter-fill")!;
    expect(fill.style.width).toBe("75%");
    expect(fill.style.getPropertyValue("--g")).toBe("66.67%"); // 50 of 75
    m.setLevel(-45); // under the gate: all pale
    expect(fill.style.getPropertyValue("--g")).toBe("100%");
    m.setLevel(-Infinity);
    expect(fill.style.width).toBe("0%");
  });
});

describe("gate meter review fixes", () => {
  it("a cancelled drag keeps the gate instead of reading (0,0)", () => {
    const { onGate, track } = make(-42);
    track.dispatchEvent(new PointerEvent("pointerdown", { clientX: 300, bubbles: true, pointerId: 1, button: 0 }));
    track.dispatchEvent(new PointerEvent("pointercancel", { clientX: 0, bubbles: true, pointerId: 1 }));
    expect(onGate).toHaveBeenLastCalledWith(-30, true);
  });

  it("only the main button drags, and the press does not select or steal focus", () => {
    const { onGate, track } = make(-42);
    track.dispatchEvent(new PointerEvent("pointerdown", { clientX: 300, bubbles: true, pointerId: 1, button: 2 }));
    expect(onGate).not.toHaveBeenCalled();
    const ev = new PointerEvent("pointerdown", { clientX: 300, bubbles: true, cancelable: true, pointerId: 2, button: 0 });
    track.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("the bar has a grab area taller than the 6 px line", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("src/styles.css", "utf8")).toMatch(/\.gmeter-track::before\s*\{[^}]*inset:\s*-\d+px 0/);
  });
});

describe("level meter for screen readers", () => {
  it("is a meter with label and range, updated at most every 250 ms", () => {
    vi.useFakeTimers();
    const { m } = make();
    const fill = m.el.querySelector<HTMLElement>('[role="meter"]')!;
    expect(fill.getAttribute("aria-label")).toBe("Pegel");
    expect(fill.getAttribute("aria-valuemin")).toBe("-60");
    expect(fill.getAttribute("aria-valuemax")).toBe("0");
    const seen = new Set<string | null>();
    for (let i = 0; i < 10; i++) {
      m.setLevel(-40 + i);
      seen.add(fill.getAttribute("aria-valuenow"));
      vi.advanceTimersByTime(16);
    }
    expect(seen.size).toBe(1);
    vi.advanceTimersByTime(300);
    m.setLevel(-20);
    expect(fill.getAttribute("aria-valuenow")).toBe("-20");
    vi.useRealTimers();
  });
});
