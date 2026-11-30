import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { openPersistence } from "./persist";
import { recordAttempt } from "./stats";
import { defaultState, serialize, STORAGE_KEY } from "./store";

function mem(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, v),
  };
}

describe("openPersistence", () => {
  it("uses IndexedDB and takes over an existing localStorage state", async () => {
    const st = defaultState();
    st.cards.c1 = recordAttempt(undefined, { ts: 1, ms: 800, correct: true })!;
    const ls = mem({ [STORAGE_KEY]: serialize(st) });
    const p = await openPersistence({ idb: new IDBFactory(), ls, now: 5 });
    expect(p.kind).toBe("indexeddb");
    expect(p.state.cards.c1.attempts).toHaveLength(1);
    expect(ls.getItem(STORAGE_KEY)).toBeNull();
  });
  it("starts fresh in an empty database", async () => {
    const p = await openPersistence({ idb: new IDBFactory(), ls: mem(), now: 5 });
    expect(p.kind).toBe("indexeddb");
    expect(p.state).toEqual(defaultState());
  });
  it("falls back to localStorage when IndexedDB is missing or broken", async () => {
    const st = defaultState();
    st.settings.lang = "en";
    const ls = mem({ [STORAGE_KEY]: serialize(st) });
    const none = await openPersistence({ idb: undefined, ls, now: 5 });
    expect(none.kind).toBe("localStorage");
    expect(none.state.settings.lang).toBe("en");
    const broken = { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory;
    const fallback = await openPersistence({ idb: broken, ls, now: 5 });
    expect(fallback.kind).toBe("localStorage");
    expect(fallback.kind === "localStorage" && fallback.error).toContain("SecurityError");
    expect(ls.getItem(STORAGE_KEY)).not.toBeNull();
  });
});
