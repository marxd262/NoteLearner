import "./styles.css";
import type { IdbStore } from "./core/db";
import { openPersistence, requestPersistence } from "./core/persist";
import { restore, type Tool } from "./core/practice";
import { type AppState, loadState, serialize, STORAGE_KEY } from "./core/store";
import { dataPage } from "./ui/data";
import { drillPage } from "./ui/drill";
import { setLocale, t } from "./ui/i18n";
import { homePage } from "./ui/home";
import { practicePage, progressPage } from "./ui/progress";
import { sessionPage } from "./ui/session";
import { scheduleSkeleton } from "./ui/skeleton";
import { guitarTestPage } from "./ui/guitar-test";
import { showNotice } from "./ui/notice";
import { applyTheme } from "./ui/theme";
import { registerPwa } from "./ui/pwa";
import { mountTracker } from "./ui/tracker";
import { setGuitarScale } from "./core/stats";

/** save() returns false (and shows a banner) when storage refuses the write, e.g. quota full. */
export type App = {
  state: AppState;
  save(): boolean;
  /** Activity for automatic practice-time tracking (answers, metronome beats …). */
  ping?(): void;
  /** The user paused or ended practice on purpose: stop automatic tracking now. */
  pauseTracking?(): void;
  /** Language or note names changed: rebuild shared chrome. */
  onLocale?(): void;
  /** Where the data lives; IndexedDB unless the browser refuses it. */
  storage?: "indexeddb" | "localStorage";
  db?: IdbStore | null;
  /** Replace everything (import); resolves to false when writing failed. */
  replace?(state: AppState): Promise<boolean>;
};
/** Renders into root; returns a cleanup function (timers, key handlers, audio). */
export type Page = (root: HTMLElement, app: App) => (() => void) | void;

const SAVE_DEBOUNCE_MS = 250;

const banner = document.createElement("div");
banner.className = "save-error";
banner.setAttribute("data-save-error", "");
banner.setAttribute("role", "alert");
banner.hidden = true;
document.getElementById("app")!.before(banner);

async function boot() {
  const root = document.getElementById("app")!;
  const stopSkeleton = scheduleSkeleton(root, location.hash); // only appears if loading is slow
  const p = await openPersistence({ idb: typeof indexedDB !== "undefined" ? indexedDB : undefined, ls: localStorage, now: Date.now() });
  const db = p.db;
  const storage = typeof navigator !== "undefined" ? navigator.storage : undefined;
  setLocale(p.state.settings);
  setGuitarScale(p.state.settings.targetMs);
  applyTheme(p.state.settings.theme);
  restore(p.state.practice, Date.now());
  banner.textContent = t().saveError;

  // other tabs learn about our writes through this channel (IndexedDB has no storage event)
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("notelearner") : null;
  let lastWritten = db ? null : localStorage.getItem(STORAGE_KEY);
  let pending: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> = Promise.resolve();

  const flush = () => {
    clearTimeout(pending);
    pending = undefined;
    if (!db) return writing;
    writing = db
      .save(app.state)
      .then((wrote) => {
        banner.hidden = true;
        if (wrote) channel?.postMessage("saved");
      })
      .catch(() => void (banner.hidden = false));
    return writing;
  };

  const app: App = {
    state: p.state,
    storage: p.kind,
    db,
    save() {
      if (db) {
        // bundle quick successive changes into one transaction
        clearTimeout(pending);
        pending = setTimeout(flush, SAVE_DEBOUNCE_MS);
        return true;
      }
      try {
        // skip identical writes: every write wakes the other tabs (see the storage listener below)
        const text = serialize(this.state);
        if (text !== lastWritten) localStorage.setItem(STORAGE_KEY, text);
        lastWritten = text;
        banner.hidden = true;
        return true;
      } catch {
        banner.hidden = false;
        return false;
      }
    },
    async replace(state) {
      app.state = state;
      if (!db) return app.save();
      try {
        clearTimeout(pending);
        await db.replaceAll(state);
        channel?.postMessage("saved");
        return true;
      } catch {
        banner.hidden = false;
        return false;
      }
    },
  };

  const routes: Record<string, Page> = {
    "#/": homePage,
    "#/drill": drillPage,
    "#/karten": sessionPage("learn"),
    "#/weak": sessionPage("weak"),
    "#/fortschritt": progressPage,
    "#/fortschritt/zeit": practicePage,
    "#/fortschritt/daten": dataPage,
    "#/fortschritt/gitarre": guitarTestPage,
  };

  const TOOL_OF: Record<string, Tool> = { "#/drill": "drill", "#/karten": "karten", "#/weak": "weak" };
  const toolOf = (hash: string): Tool => TOOL_OF[hash] ?? "other";
  let currentTool = toolOf(location.hash);
  let tracker = mountTracker(app, () => currentTool);
  app.ping = () => tracker.ping();
  app.pauseTracking = () => tracker.pauseAuto();
  app.onLocale = () => {
    banner.textContent = t().saveError;
    tracker.destroy();
    tracker = mountTracker(app, () => currentTool);
  };

  let cleanup: (() => void) | void;

  function render() {
    tracker.route(currentTool); // book running clocks to the page being left
    currentTool = toolOf(location.hash);
    const page = routes[location.hash];
    if (!page) {
      location.hash = "#/";
      return;
    }
    cleanup?.();
    root.replaceChildren();
    cleanup = page(root, app);
  }

  function takeOver(state: AppState) {
    app.state = state;
    setLocale(state.settings);
    setGuitarScale(state.settings.targetMs);
    applyTheme(state.settings.theme);
    app.onLocale?.();
    render();
    showNotice(t().takenOver); // the page was rebuilt from another tab's save: say why
  }

  window.addEventListener("hashchange", render);
  // leaving or hiding the page: write now instead of after the debounce
  window.addEventListener("pagehide", () => void flush());
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void flush());

  // another tab saved: write our own pending changes first (attempts only append), then take over the merged state
  channel?.addEventListener("message", async () => {
    if (!db) return;
    await flush();
    const fresh = await db.load();
    if (fresh) takeOver(fresh);
  });
  window.addEventListener("storage", (e) => {
    if (db || e.key !== STORAGE_KEY || e.newValue === null || e.newValue === lastWritten) return;
    lastWritten = e.newValue;
    takeOver(loadState(localStorage, Date.now()));
  });
  stopSkeleton();
  render();
  registerPwa(); // offline and install, only on the hosted version
  // ask once for persistent storage so the browser does not evict the data when space runs low
  if (await requestPersistence(storage, app.state)) app.save();
}

void boot();
