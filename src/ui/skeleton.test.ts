// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { scheduleSkeleton } from "./skeleton";

afterEach(() => vi.useRealTimers());

describe("loading skeleton", () => {
  it("appears only when loading takes longer than 200 ms", () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    scheduleSkeleton(root, "#/");
    vi.advanceTimersByTime(150);
    expect(root.querySelector(".sk")).toBeNull();
    vi.advanceTimersByTime(100);
    expect(root.querySelector(".sk")).not.toBeNull();
    expect(root.getAttribute("aria-busy")).toBe("true");
  });
  it("is never shown when loading finishes in time", () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    const stop = scheduleSkeleton(root, "#/");
    vi.advanceTimersByTime(100);
    stop();
    vi.advanceTimersByTime(500);
    expect(root.querySelector(".sk")).toBeNull();
    expect(root.hasAttribute("aria-busy")).toBe(false);
  });
  it("has the shape of the page being opened", () => {
    vi.useFakeTimers();
    const home = document.createElement("div");
    scheduleSkeleton(home, "#/");
    const session = document.createElement("div");
    scheduleSkeleton(session, "#/karten");
    vi.advanceTimersByTime(250);
    expect(home.querySelectorAll(".sk-tool")).toHaveLength(4);
    expect(home.querySelector(".sk-board")).not.toBeNull();
    expect(session.querySelectorAll(".sk-tool")).toHaveLength(0);
    expect(session.querySelector(".sk-board")).not.toBeNull();
  });
  it("stop() clears the busy flag once the real page renders", () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    const stop = scheduleSkeleton(root, "#/drill");
    vi.advanceTimersByTime(300);
    stop();
    expect(root.hasAttribute("aria-busy")).toBe(false);
  });
});
