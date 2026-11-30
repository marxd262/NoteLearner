import { browserLanguages, preferredLang } from "../core/store";
/**
 * Placeholder in the shape of the page being opened, shown only when loading the data
 * (IndexedDB) takes longer than SHOW_AFTER_MS – fast starts never flash it.
 */
const SHOW_AFTER_MS = 200;

const board = `<div class="sk sk-board"></div>`;
const HOME = `
  <div class="sk-head"><div class="sk sk-line" style="width:140px"></div><div class="sk sk-line" style="width:280px"></div></div>
  <div class="sk sk-line" style="width:min(520px,80%)"></div>
  <div class="tools sk-tools">${'<div class="sk sk-tool"></div>'.repeat(4)}</div>
  <div class="sk-panel">${board}${board}</div>`;
const PAGE = `
  <div class="sk sk-line" style="width:72px"></div>
  <div class="sk sk-title"></div>
  <div class="sk sk-line" style="width:min(640px,90%)"></div>
  <div class="sk sk-note"></div>
  ${board}`;

/** Returns stop(): call it right before the real page renders. */
export function scheduleSkeleton(root: HTMLElement, hash: string): () => void {
  const timer = setTimeout(() => {
    root.setAttribute("aria-busy", "true");
    const de = preferredLang(browserLanguages()) === "de"; // the same language the new state will get
    root.innerHTML = `<div class="skeleton" role="status" aria-label="${de ? "Lädt …" : "Loading …"}">${hash === "" || hash === "#/" ? HOME : PAGE}</div>`;
  }, SHOW_AFTER_MS);
  return () => {
    clearTimeout(timer);
    root.removeAttribute("aria-busy");
  };
}
