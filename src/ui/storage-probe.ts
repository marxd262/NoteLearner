/**
 * Finds out how safe the data is in this browser: does a marker survive a browser restart
 * (localStorage and IndexedDB separately), how big is the quota, is storage persistent.
 * A restart cannot be detected reliably (session restore brings sessionStorage back), so the probe
 * only reports since when its marker exists: if that date stays the same across restarts, data survives.
 */
type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };
export type ProbeState = "new" | "kept";
export type Probe = {
  ls: { ok: boolean; firstSeen: number | null; state: ProbeState | null };
  idb: { ok: boolean; error?: string; firstSeen: number | null; state: ProbeState | null };
  quota: number | null;
  usage: number | null;
  persisted: boolean | null;
};

const MARK = "notelearner.probe";
const IDB_TIMEOUT_MS = 2000;

const stateOf = (firstSeen: number, now: number): ProbeState => (firstSeen === now ? "new" : "kept");

function idbMark(idb: IDBFactory, now: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), IDB_TIMEOUT_MS);
    const fail = (e: unknown) => {
      clearTimeout(timer);
      reject(e instanceof Error ? e : new Error(String((e as { message?: string })?.message ?? e)));
    };
    const open = idb.open(MARK, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("probe");
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("probe", "readwrite");
      const store = tx.objectStore("probe");
      const get = store.get("firstSeen");
      get.onsuccess = () => {
        const first = typeof get.result === "number" ? get.result : now;
        if (get.result === undefined) store.put(now, "firstSeen");
        tx.oncomplete = () => {
          clearTimeout(timer);
          db.close();
          resolve(first);
        };
      };
      tx.onerror = () => fail(tx.error);
    };
  });
}

export async function runProbe(
  env: { ls: KV; idb?: IDBFactory; storage?: StorageManager },
  now = Date.now(),
): Promise<Probe> {
  const r: Probe = {
    ls: { ok: false, firstSeen: null, state: null },
    idb: { ok: false, firstSeen: null, state: null },
    quota: null,
    usage: null,
    persisted: null,
  };
  try {
    const first = Number(env.ls.getItem(MARK) ?? now);
    env.ls.setItem(MARK, String(first));
    r.ls = { ok: true, firstSeen: first, state: stateOf(first, now) };
  } catch {
    /* localStorage unavailable: stays ok: false */
  }
  if (env.idb) {
    try {
      const first = await idbMark(env.idb, now);
      r.idb = { ok: true, firstSeen: first, state: stateOf(first, now) };
    } catch (e) {
      r.idb = { ok: false, error: (e as Error).message, firstSeen: null, state: null };
    }
  } else r.idb.error = "IndexedDB fehlt";
  try {
    const est = await env.storage?.estimate?.();
    r.quota = est?.quota ?? null;
    r.usage = est?.usage ?? null;
    r.persisted = (await env.storage?.persisted?.()) ?? null;
  } catch {
    /* not supported for this origin */
  }
  return r;
}
