import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { IdbStore } from "./db";
import { type AppState, defaultState, normalizeState, serialize } from "./store";

describe("guitar data", () => {
  it("defaults", () => {
    const s = defaultState().settings;
    expect(s.answerInput).toBe("keyboard");
    expect(s.targetMs.guitar).toBe(5000);
    expect(s.autoNextBy).toEqual({ keyboard: { on: false, okMs: 800, badMs: 1500 }, guitar: { on: true, okMs: 1500, badMs: 4000 } });
  });

  it("old autoNext: true is taken over; bad values fall back", () => {
    const raw = JSON.parse(JSON.stringify(defaultState()));
    delete raw.settings.autoNextBy;
    raw.settings.autoNext = true;
    raw.settings.answerInput = "kazoo";
    raw.settings.targetMs.guitar = -5;
    const s = (normalizeState(raw) as AppState).settings;
    expect(s.autoNextBy.keyboard.on).toBe(true);
    expect(s.autoNextBy.guitar).toEqual({ on: true, okMs: 1500, badMs: 4000 });
    expect(s.answerInput).toBe("keyboard");
    expect(s.targetMs.guitar).toBe(100); // clamped like the other targets
  });

  it("auto-next times are clamped to 0.5–10 s", () => {
    const raw = JSON.parse(JSON.stringify(defaultState()));
    raw.settings.autoNextBy = { keyboard: { on: true, okMs: 100, badMs: 1234 }, guitar: { on: false, okMs: 99_000, badMs: "x" } };
    const s = (normalizeState(raw) as AppState).settings;
    expect(s.autoNextBy.keyboard).toEqual({ on: true, okMs: 500, badMs: 1234 });
    expect(s.autoNextBy.guitar).toEqual({ on: false, okMs: 10_000, badMs: 4000 });
  });

  it("compact attempts keep the flags and read old 3-element rows", () => {
    const st = defaultState();
    st.cards["x"] = {
      attempts: [{ ts: 1000, ms: 900, correct: true }, { ts: 2000, ms: 2500, correct: false, input: "guitar", corrected: true }],
      total: 2, wrong: 1, firstSeen: 1000,
    };
    const json = serialize(st);
    expect(json).toContain("[1,900,1]");
    expect(json).toContain("[2,2500,0,3]");
    const back = (normalizeState(JSON.parse(json)) as AppState).cards["x"].attempts;
    expect(back[0]).toEqual({ ts: 1000, ms: 900, correct: true });
    expect(back[1]).toEqual({ ts: 2000, ms: 2500, correct: false, input: "guitar", corrected: true });
  });

  it("IdbStore writes the new fields and updates a corrected last attempt without a duplicate", async () => {
    const db = await IdbStore.open(new IDBFactory());
    const st = defaultState();
    st.cards["c"] = { attempts: [{ ts: 1000, ms: 2000, correct: false, input: "guitar" }], total: 1, wrong: 1, firstSeen: 1000 };
    await db.save(st);
    st.cards["c"] = { ...st.cards["c"], attempts: [{ ts: 1000, ms: 2000, correct: true, input: "guitar", corrected: true }], wrong: 0 };
    await db.save(st);
    let back = (await db.load())!;
    expect(back.cards["c"].attempts).toEqual([{ ts: 1000, ms: 2000, correct: true, input: "guitar", corrected: true }]);
    expect(back.cards["c"].wrong).toBe(0);
    // after a load the store must still know which row to update
    back.cards["c"].attempts[0] = { ...back.cards["c"].attempts[0], correct: false };
    await db.save(back);
    back = (await db.load())!;
    expect(back.cards["c"].attempts).toHaveLength(1);
    expect(back.cards["c"].attempts[0].correct).toBe(false);
  });

  it("a correction made while a save is running is written by the next save", async () => {
    const db = await IdbStore.open(new IDBFactory());
    const st = defaultState();
    st.cards["c"] = { attempts: [{ ts: 1000, ms: 2000, correct: true }], total: 1, wrong: 0, firstSeen: 1000 };
    await db.save(st);
    st.cards["c"] = { ...st.cards["c"], attempts: [...st.cards["c"].attempts, { ts: 5000, ms: 2500, correct: false, input: "guitar" }] };
    const running = db.save(st); // the new attempt is being written …
    for (let i = 0; i < 3; i++) await Promise.resolve(); // write() has read the state, its transaction is open
    st.cards["c"] = { ...st.cards["c"], attempts: [st.cards["c"].attempts[0], { ts: 5000, ms: 2500, correct: true, input: "guitar", corrected: true }] };
    await running; // … and corrected before that write finished
    await db.save(st);
    const back = (await db.load())!;
    expect(back.cards["c"].attempts.at(-1)).toEqual({ ts: 5000, ms: 2500, correct: true, input: "guitar", corrected: true });
  });
});
