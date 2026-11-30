import { IdbStore } from "./db";
import { type AppState, defaultState, loadState } from "./store";

export type Persistence =
  | { kind: "indexeddb"; db: IdbStore; state: AppState }
  | { kind: "localStorage"; db: null; state: AppState; error?: string };

/** IndexedDB when available (taking over an old localStorage state once), otherwise localStorage as before. */
export async function openPersistence(env: { idb?: IDBFactory; ls: Storage; now: number }): Promise<Persistence> {
  if (!env.idb) return { kind: "localStorage", db: null, state: loadState(env.ls, env.now) };
  try {
    const db = await IdbStore.open(env.idb);
    await db.migrateFrom(env.ls, env.now);
    return { kind: "indexeddb", db, state: (await db.load()) ?? defaultState() };
  } catch (e) {
    return { kind: "localStorage", db: null, state: loadState(env.ls, env.now), error: String((e as Error)?.message ?? e) };
  }
}

/**
 * Ask the browser once to keep the data even when space runs low. Returns true if it asked now.
 * A refusal is remembered (settings.persistAsked) so the question does not come back on every start.
 */
export async function requestPersistence(storage: StorageManager | undefined, state: AppState): Promise<boolean> {
  if (!storage?.persist || !storage.persisted || state.settings.persistAsked) return false;
  if (await storage.persisted()) return false;
  state.settings.persistAsked = true;
  await storage.persist();
  return true;
}
