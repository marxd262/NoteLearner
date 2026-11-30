import { describe, expect, it } from "vitest";
import { runProbe } from "./storage-probe";

function mem(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("restart probe", () => {
  it("first visit: sets the marker", async () => {
    const r = await runProbe({ ls: mem() }, 1000);
    expect(r.ls).toEqual({ ok: true, firstSeen: 1000, state: "new" });
  });
  it("later visits report since when the marker exists (session restore makes restarts undetectable)", async () => {
    const ls = mem();
    await runProbe({ ls }, 1000);
    expect((await runProbe({ ls }, 9000)).ls).toEqual({ ok: true, firstSeen: 1000, state: "kept" });
  });
  it("reports IndexedDB as unavailable when the browser has none", async () => {
    const r = await runProbe({ ls: mem() }, 1000);
    expect(r.idb.ok).toBe(false);
    expect(r.quota).toBeNull();
  });
});
