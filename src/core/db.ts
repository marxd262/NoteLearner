import { type Interval } from "./practice";
import type { Attempt } from "./stats";
import { type AppState, loadState, normalizeState, STORAGE_KEY, withFlags } from "./store";

export const DB_NAME = "notelearner";
export const DB_VERSION = 1;
const STORES = ["attempts", "practice", "state"] as const;

type AttemptRow = { id?: number; cardId: string; ts: number; ms: number; correct: boolean; input?: "guitar"; corrected?: true };
const rowOf = (cardId: string, a: Attempt): AttemptRow => ({ cardId, ...withFlags({ ts: a.ts, ms: a.ms, correct: a.correct }, a.input, a.corrected) });
/** What makes an attempt different after a correction. */
const sig = (a: Attempt | undefined) => (a ? `${a.ts}|${a.ms}|${a.correct}|${a.input ?? ""}|${a.corrected ?? ""}` : "");
type StateRow = { key: string; value: unknown };
export type StoreStats = { count: number; oldest: number | null; newest: number | null };
export type DbStats = {
  attempts: StoreStats;
  practice: StoreStats;
  stateKeys: string[];
  version: number;
  migratedAt: number | null;
};

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
  });

/**
 * Persistence in IndexedDB: attempts and practice phases as rows, small settings as key/value rows.
 * The app keeps computing on the in-memory AppState; save() writes only what changed since the last save.
 */
export class IdbStore {
  private savedAttempts = new Map<string, number>(); // cardId → attempts already in the db
  private savedLast = new Map<string, string>(); // cardId → signature of its last attempt as written
  private lastKey = new Map<string, number>(); // cardId → row id of its last attempt, to update it after a correction
  private savedPhases = new Map<number, string>(); // row id → "start|end|tool" as last written
  private savedState = ""; // JSON of the key/value rows as last written
  private queue: Promise<unknown> = Promise.resolve(); // writes run one after another, never interleaved

  private constructor(private db: IDBDatabase) {}

  static async open(factory: IDBFactory, name = DB_NAME): Promise<IdbStore> {
    const open = factory.open(name, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      const attempts = db.createObjectStore("attempts", { keyPath: "id", autoIncrement: true });
      attempts.createIndex("cardId", "cardId");
      attempts.createIndex("ts", "ts");
      const practice = db.createObjectStore("practice", { keyPath: "id", autoIncrement: true });
      practice.createIndex("start", "start");
      practice.createIndex("tool", "tool");
      db.createObjectStore("state", { keyPath: "key" });
    };
    return new IdbStore(await req(open));
  }

  close() {
    this.db.close();
  }

  /** The stored state, or null when the database is still empty. */
  async load(): Promise<AppState | null> {
    const tx = this.db.transaction(STORES, "readonly");
    const [attempts, phases, rows] = await Promise.all([
      req(tx.objectStore("attempts").getAll()) as Promise<AttemptRow[]>,
      req(tx.objectStore("practice").getAll()) as Promise<Interval[]>,
      req(tx.objectStore("state").getAll()) as Promise<StateRow[]>,
    ]);
    const kv = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, any>;
    if (!kv.settings) return null;

    const meta = (kv.cardMeta ?? {}) as Record<string, { total: number; wrong: number; firstSeen: number }>;
    const cards: Record<string, { attempts: Attempt[]; total: number; wrong: number; firstSeen: number }> = {};
    this.lastKey.clear();
    for (const a of attempts) {
      const c = (cards[a.cardId] ??= { attempts: [], total: 0, wrong: 0, firstSeen: a.ts });
      c.attempts.push(withFlags({ ts: a.ts, ms: a.ms, correct: a.correct }, a.input, a.corrected));
      if (a.id !== undefined) this.lastKey.set(a.cardId, a.id); // rows come in key order: the last one wins
    }
    for (const [id, c] of Object.entries(cards)) {
      const m = meta[id];
      c.total = m?.total ?? c.attempts.length;
      c.wrong = m?.wrong ?? c.attempts.filter((a) => !a.correct).length;
      c.firstSeen = m?.firstSeen ?? c.firstSeen;
    }
    const clocks = kv.clocks ?? {};
    const state = normalizeState({
      version: 2,
      settings: kv.settings,
      unlocked: kv.unlocked ?? {},
      cards,
      practice: { log: phases, stopwatch: clocks.stopwatch, timer: clocks.timer, lastSeen: clocks.lastSeen },
      lastExport: kv.lastExport ?? null,
    });
    if ("error" in state) return null;
    this.track(state);
    return state;
  }

  /** Write what changed since the last save in one transaction. Returns true if anything was written. */
  save(state: AppState): Promise<boolean> {
    const run = this.queue.then(() => this.write(state));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async write(state: AppState): Promise<boolean> {
    const tx = this.db.transaction(STORES, "readwrite");
    const attempts = tx.objectStore("attempts");
    const practice = tx.objectStore("practice");
    let wrote = false;

    const counts = new Map(this.savedAttempts);
    for (const [cardId, c] of Object.entries(state.cards)) {
      const from = this.savedAttempts.get(cardId) ?? 0;
      const fresh = c.attempts.slice(from);
      fresh.forEach((a, i) => {
        const r = attempts.add(rowOf(cardId, a));
        if (i === fresh.length - 1) r.onsuccess = () => this.lastKey.set(cardId, r.result as number);
        wrote = true;
      });
      // a correction changes the last attempt in place: update its row instead of adding one
      const key = this.lastKey.get(cardId);
      if (!fresh.length && from > 0 && key !== undefined && sig(c.attempts.at(-1)) !== this.savedLast.get(cardId)) {
        attempts.put({ ...rowOf(cardId, c.attempts.at(-1)!), id: key });
        wrote = true;
      }
      counts.set(cardId, c.attempts.length);
    }

    const phases = new Map(this.savedPhases);
    const present = new Set(state.practice.log.map((i) => i.id));
    for (const id of this.savedPhases.keys())
      if (!present.has(id)) {
        practice.delete(id); // removed by the user
        phases.delete(id);
        wrote = true;
      }
    for (const iv of state.practice.log) {
      const sig = `${iv.start}|${iv.end}|${iv.tool}`;
      if (iv.id === undefined) {
        const r = practice.add({ start: iv.start, end: iv.end, tool: iv.tool });
        r.onsuccess = () => {
          iv.id = r.result as number;
          phases.set(iv.id, sig);
        };
        wrote = true;
      } else if (phases.get(iv.id) !== sig) {
        practice.put({ id: iv.id, start: iv.start, end: iv.end, tool: iv.tool });
        phases.set(iv.id, sig);
        wrote = true;
      }
    }

    const rows = this.stateRows(state);
    const rowsJson = JSON.stringify(rows);
    if (rowsJson !== this.savedState) {
      const store = tx.objectStore("state");
      for (const r of rows) store.put(r);
      wrote = true;
    }

    // what this transaction wrote, taken now: a correction made while it runs must still look unsaved afterwards
    const last = new Map(Object.entries(state.cards).map(([id, c]) => [id, sig(c.attempts.at(-1))]));
    await done(tx);
    this.savedAttempts = counts;
    this.savedLast = last;
    this.savedPhases = phases;
    this.savedState = rowsJson;
    return wrote;
  }

  /** Replace everything, e.g. after an import. */
  replaceAll(state: AppState): Promise<void> {
    const run = this.queue.then(() => this.replace(state));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async replace(state: AppState): Promise<void> {
    const tx = this.db.transaction(STORES, "readwrite");
    for (const s of STORES) tx.objectStore(s).clear();
    await done(tx);
    this.savedAttempts.clear();
    this.savedLast.clear();
    this.lastKey.clear();
    this.savedPhases.clear();
    this.savedState = "";
    for (const iv of state.practice.log) delete iv.id;
    await this.write(state);
  }

  /** Move a localStorage state into the empty database; the old key is removed only after verifying. */
  async migrateFrom(ls: Storage, now: number): Promise<AppState | null> {
    const empty = (await req(this.db.transaction("state").objectStore("state").get("settings"))) === undefined;
    if (!empty || ls.getItem(STORAGE_KEY) === null) return null;
    const state = loadState(ls, now);
    await this.replaceAll(state);
    const tx = this.db.transaction("state", "readwrite");
    tx.objectStore("state").put({ key: "migratedAt", value: now });
    await done(tx);
    const expected = Object.values(state.cards).reduce((n, c) => n + c.attempts.length, 0);
    if ((await this.stats()).attempts.count === expected) ls.removeItem(STORAGE_KEY);
    return state;
  }

  async stats(): Promise<DbStats> {
    const tx = this.db.transaction(STORES, "readonly");
    const edge = async (store: string, index: string): Promise<StoreStats> => {
      const s = tx.objectStore(store);
      const [count, first, last] = await Promise.all([
        req(s.count()),
        req(s.index(index).openCursor()),
        req(s.index(index).openCursor(null, "prev")),
      ]);
      const key = (c: IDBCursorWithValue | null) => (c ? (c.key as number) : null);
      return { count, oldest: key(first), newest: key(last) };
    };
    const [attempts, practice, keys, migratedAt] = await Promise.all([
      edge("attempts", "ts"),
      edge("practice", "start"),
      req(tx.objectStore("state").getAllKeys()),
      req(tx.objectStore("state").get("migratedAt")) as Promise<StateRow | undefined>,
    ]);
    return {
      attempts,
      practice,
      stateKeys: (keys as string[]).filter((k) => k !== "migratedAt"),
      version: this.db.version,
      migratedAt: (migratedAt?.value as number | undefined) ?? null,
    };
  }

  private stateRows(state: AppState): StateRow[] {
    const cardMeta = Object.fromEntries(
      Object.entries(state.cards).map(([id, c]) => [id, { total: c.total, wrong: c.wrong, firstSeen: c.firstSeen }]),
    );
    const p = state.practice;
    return [
      { key: "settings", value: state.settings },
      { key: "unlocked", value: state.unlocked },
      { key: "cardMeta", value: cardMeta },
      { key: "clocks", value: { stopwatch: p.stopwatch, timer: p.timer, lastSeen: p.lastSeen } },
      { key: "lastExport", value: state.lastExport },
    ];
  }

  /** After a load, everything in memory is already in the db. */
  private track(state: AppState) {
    this.savedAttempts = new Map(Object.entries(state.cards).map(([id, c]) => [id, c.attempts.length]));
    this.savedLast = new Map(Object.entries(state.cards).map(([id, c]) => [id, sig(c.attempts.at(-1))]));
    this.savedPhases = new Map(state.practice.log.filter((i) => i.id !== undefined).map((i) => [i.id!, `${i.start}|${i.end}|${i.tool}`]));
    this.savedState = JSON.stringify(this.stateRows(state));
  }
}
