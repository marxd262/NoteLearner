import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { IdbStore } from "./db";
import { ping } from "./practice";
import { recordAttempt } from "./stats";
import { defaultState, serialize, STORAGE_KEY } from "./store";

const fresh = () => IdbStore.open(new IDBFactory());
const answer = (st: ReturnType<typeof defaultState>, id: string, ts: number, ms = 900, correct = true) =>
  (st.cards[id] = recordAttempt(st.cards[id], { ts, ms, correct })!);

function mem(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, v),
  };
}

describe("IdbStore", () => {
  it("an empty database loads as null", async () => {
    expect(await (await fresh()).load()).toBeNull();
  });
  it("round-trips settings, attempts, practice and clocks", async () => {
    const db = await fresh();
    const st = defaultState();
    st.settings.lang = "en";
    st.settings.targetMs.pos2name = 2500;
    answer(st, "gtr6-std:pos2name:0:0", 1000);
    answer(st, "gtr6-std:pos2name:0:0", 2000, 4000, false);
    ping(st.practice, 5000, "karten");
    st.practice.stopwatch = { acc: 7000, since: null };
    st.lastExport = 123;
    await db.save(st);
    const back = (await db.load())!;
    expect(back.settings.lang).toBe("en");
    expect(back.settings.targetMs.pos2name).toBe(2500);
    expect(back.cards["gtr6-std:pos2name:0:0"]).toMatchObject({ total: 2, wrong: 1, firstSeen: 1000 });
    expect(back.cards["gtr6-std:pos2name:0:0"].attempts).toEqual([
      { ts: 1000, ms: 900, correct: true }, { ts: 2000, ms: 4000, correct: false },
    ]);
    expect(back.practice.log.map((i) => ({ start: i.start, end: i.end, tool: i.tool }))).toEqual([{ start: 5000, end: 5000, tool: "karten" }]);
    expect(back.practice.stopwatch).toEqual({ acc: 7000, since: null });
    expect(back.lastExport).toBe(123);
  });
  it("writes only new attempts and updates a phase in place", async () => {
    const db = await fresh();
    const st = defaultState();
    answer(st, "c1", 1);
    ping(st.practice, 1000, "karten");
    await db.save(st);
    answer(st, "c1", 2);
    answer(st, "c2", 3);
    ping(st.practice, 10_000, "karten"); // extends the same phase (within the 15 s idle window)
    await db.save(st);
    await db.save(st); // nothing new
    const s = await db.stats();
    expect(s.attempts.count).toBe(3);
    expect(s.practice.count).toBe(1);
    const back = (await db.load())!;
    expect(back.practice.log[0].end).toBe(10_000);
  });
  it("overlapping saves never write an attempt twice", async () => {
    const db = await fresh();
    const st = defaultState();
    answer(st, "c1", 1);
    answer(st, "c1", 2);
    await Promise.all([db.save(st), db.save(st), db.save(st)]);
    expect((await db.stats()).attempts.count).toBe(2);
  });
  it("replaceAll swaps everything (import)", async () => {
    const db = await fresh();
    const a = defaultState();
    answer(a, "c1", 1);
    answer(a, "c1", 2);
    await db.save(a);
    const b = defaultState();
    answer(b, "c9", 5);
    await db.replaceAll(b);
    const back = (await db.load())!;
    expect(Object.keys(back.cards)).toEqual(["c9"]);
    expect((await db.stats()).attempts.count).toBe(1);
  });
  it("migrates a localStorage state once and removes it only after verifying", async () => {
    const db = await fresh();
    const st = defaultState();
    answer(st, "c1", 1);
    answer(st, "c2", 2);
    const ls = mem({ [STORAGE_KEY]: serialize(st) });
    const migrated = (await db.migrateFrom(ls, 99_000))!;
    expect(Object.keys(migrated.cards).sort()).toEqual(["c1", "c2"]);
    expect(ls.getItem(STORAGE_KEY)).toBeNull();
    expect((await db.stats()).migratedAt).toBe(99_000);
    expect(await db.migrateFrom(mem({ [STORAGE_KEY]: serialize(st) }), 1)).toBeNull(); // db not empty any more
  });
  it("stats report counts, oldest and newest per store", async () => {
    const db = await fresh();
    const st = defaultState();
    answer(st, "c1", 10);
    answer(st, "c1", 30);
    ping(st.practice, 500, "drill");
    await db.save(st);
    const s = await db.stats();
    expect(s.attempts).toEqual({ count: 2, oldest: 10, newest: 30 });
    expect(s.practice).toEqual({ count: 1, oldest: 500, newest: 500 });
    expect(s.version).toBe(1);
    expect(s.stateKeys).toEqual(expect.arrayContaining(["settings", "unlocked", "cardMeta", "clocks", "lastExport"]));
  });
});

describe("IdbStore edits", () => {
  it("persists deleted and edited phases", async () => {
    const { removeEntry, updateEntry } = await import("./practice");
    const db = await fresh();
    const st = defaultState();
    st.practice.log.push({ start: 0, end: 1000, tool: "drill" }, { start: 5000, end: 9000, tool: "karten" });
    await db.save(st);
    removeEntry(st.practice, st.practice.log[0]);
    updateEntry(st.practice, st.practice.log[0], { start: 5000, end: 7000, tool: "weak" });
    await db.save(st);
    const back = (await db.load())!;
    expect(back.practice.log.map((i) => [i.start, i.end, i.tool])).toEqual([[5000, 7000, "weak"]]);
    expect((await db.stats()).practice.count).toBe(1);
  });
});
