import { buildCards, type Card, cardIdFor, type Direction, targetFor, unlockOrder } from "../core/cards";
import { INSTRUMENTS, stringNumber } from "../core/instrument";
import { confidence } from "../core/stats";
import { dayStart, type Interval, totalsByTool } from "../core/practice";
import { getUnlocked, storageUsage } from "../core/store";
import { unlockedCardIds, unlockedZoneIds } from "../core/unlock";
import type { Page } from "../main";
import { durationText, kbd, secs } from "./fmt";
import { renderFretboard } from "./fretboard";
import { attachPopup, cardPopupHtml, heat, heatMarks, UNSEEN } from "./heat";
import { dayBars, lastDays, sumMs, toolSplit } from "./practice-view";
import { label, LANG_NAMES, NAMING_NAMES, setLocale, t } from "./i18n";
import { ICON } from "./icons";
import { applyTheme } from "./theme";
import { logoMark } from "./logo";

// the core learning mode first; progress is information, so it sits last and quieter
const TOOL_ROUTES = ["karten", "drill", "weak", "fortschritt"];
const icon = (d: string) =>
  `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TOOL_ICONS: Record<string, string> = {
  karten: icon(`<rect x="3.5" y="5.5" width="10" height="12" rx="2"/><path d="M7 3.5h7.5a2 2 0 0 1 2 2v9"/>`),
  drill: icon(`<path d="M7 17.5h6l-2.5-14h-1z"/><path d="M5.5 17.5h9M10 12l4-6"/>`),
  weak: icon(`<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="3"/><circle cx="10" cy="10" r="0.5"/>`),
  fortschritt: icon(`<path d="M3.5 16.5h13M6 13.5v-3M10 13.5v-7M14 13.5v-5"/>`),
};
const DIRS: Direction[] = ["pos2name", "name2pos"];
const BACKUP_REMIND_DAYS = 14;
let homeKeys: (() => void) | undefined; // removes the current page's key listener
let standDir: Direction = "pos2name"; // the board shown in "Stand"; kept while the tab stays open
const options = (names: Record<string, string>, cur: string) =>
  Object.entries(names)
    .map(([v, n]) => `<option value="${v}"${v === cur ? " selected" : ""}>${n}</option>`)
    .join("");

export const homePage: Page = (root, app) => {
  const tr = t();
  const th = tr.home;
  const settings = app.state.settings;
  // backups now live in Progress › Data; the start page only reminds when one is due
  const hasData = Object.keys(app.state.cards).length > 0 || app.state.practice.log.length > 0;
  const backupAge = app.state.lastExport === null ? null : Math.floor((Date.now() - app.state.lastExport) / 86_400_000);
  const backupHint = hasData && (backupAge === null || backupAge >= BACKUP_REMIND_DAYS)
    ? `<p class="backup-hint"><a href="#/fortschritt/daten" data-backup-hint>${tr.progress.backupHint(backupAge)} · ${tr.progress.backupHintLink} →</a></p>`
    : "";
  const usage = storageUsage(app.state, typeof localStorage !== "undefined" ? localStorage : undefined);
  const inst = INSTRUMENTS.find((i) => i.id === settings.instrumentId) ?? INSTRUMENTS[0];
  const totals = { pos2name: 0, name2pos: 0 };
  for (const c of buildCards(inst)) if (c.dir !== "zone") totals[c.dir]++;
  const unlockedAll = DIRS.reduce((n, d) => n + unlockedCardIds(inst, d, getUnlocked(app.state, inst)[d]).size, 0);
  // each mode card ends in a small piece of that mode, all at the same height
  const toolPiece = (r: string) => {
    const u = getUnlocked(app.state, inst);
    if (r === "karten") {
      const ids = unlockedCardIds(inst, "pos2name", u.pos2name);
      const cells = unlockOrder(inst)
        .map((p) => {
          const id = cardIdFor(inst, "pos2name", p);
          const st = app.state.cards[id];
          const c = !ids.has(id) ? "var(--line-strong)" /* on the card, not the wood: follow the design */ : st?.attempts.length ? heat(confidence(st, settings.targetMs.pos2name)) : UNSEEN;
          return `<span style="background:${c}"></span>`;
        })
        .join("");
      const text = th.meta.karten(unlockedAll, totals.pos2name + totals.name2pos);
      return `<span class="tool-piece piece-strip" role="img" aria-label="${text}" title="${text}">${cells}</span>`;
    }
    if (r === "drill") {
      const step = settings.drill.step;
      const steps = [1, 2, 3, 4, 5, 6].map((n) => `<span class="${n === step ? "on" : n < step ? "done" : ""}">${n}</span>`).join("");
      return `<span class="tool-piece piece-steps" aria-label="${th.meta.drill(step, settings.drill.bpm)}">${steps}</span>`;
    }
    if (r === "weak") return `<span class="tool-piece piece-chips" aria-label="${th.meta.weak(settings.weakN)}">${weakChips()}</span>`;
    const today = sumMs(totalsByTool(app.state.practice.log, dayStart(Date.now()), Date.now() + 1));
    return `<span class="tool-piece piece-text">${th.meta.fortschritt(durationText(today))}</span>`;
  };
  /** The four shakiest cards of the chosen types; practised ones before ones never answered. */
  const weakChips = () => {
    const u = getUnlocked(app.state, inst);
    const free = new Set(settings.cardTypes.flatMap((k) => [...(k === "zone" ? unlockedZoneIds(inst, u.name2pos) : unlockedCardIds(inst, k, u[k]))]));
    const conf = (c: Card) => confidence(app.state.cards[c.id], targetFor(c, settings.targetMs));
    const practised = (c: Card) => (app.state.cards[c.id]?.attempts.length ? 0 : 1);
    const chip = (c: Card) => {
      const where = c.dir === "zone" ? `${c.from}–${c.to}` : String(stringNumber(inst, c.string));
      return `<span class="chip">${label(c.pc, "sharp")} · ${where}</span>`;
    };
    // a chip names a spot (note on a string), so frets 0/12 and both directions collapse into the weakest one
    const chips = buildCards(inst)
      .filter((c) => free.has(c.id))
      .sort((a, b) => practised(a) - practised(b) || conf(a) - conf(b))
      .map(chip);
    const list = [...new Set(chips)].slice(0, 4);
    return list.length ? list.join("") : "–";
  };

  root.innerHTML = `
    <header class="home-head">
      <h1 class="wordmark">${logoMark(24)}NoteLearner</h1>
      <section class="backup">
        <label class="pick">${th.language} <select data-lang>${options(LANG_NAMES, settings.lang)}</select></label>
        <label class="pick">${th.naming} <select data-naming>${options(NAMING_NAMES, settings.naming)}</select></label>
        <label class="pick">${th.theme} <select data-theme-pick>${options(th.themes, settings.theme)}</select></label>
      </section>
    </header>
    <div class="lede-row"><p class="lede">${th.tagline}</p>${backupHint}</div>
    ${app.storage !== "indexeddb" && usage > 0.8 ? `<p class="warn" role="alert"><a href="#/fortschritt/daten">${th.storageWarn(Math.round(usage * 100))}</a></p>` : ""}
    <nav class="tools" aria-label="${th.modes}">
      ${TOOL_ROUTES.map((r, i) => `<a class="tool mode-${r}" href="#/${r}" aria-keyshortcuts="${i + 1}">
        <span class="tool-head">${TOOL_ICONS[r]}<h2>${th.tools[r][0]}</h2><span class="tool-go">${ICON.arrowRight}</span><span class="tool-key">${kbd(String(i + 1))}</span></span>
        <p>${th.tools[r][1]}</p>
        ${toolPiece(r)}</a>`).join("")}
    </nav>
    <section class="stand" data-stand></section>
    <section class="practice" data-practice></section>`;
  const stand = root.querySelector<HTMLElement>("[data-stand]")!;
  const popup = attachPopup(root);

  // one board at a time; the tabs keep both counts visible
  const u = getUnlocked(app.state, inst);
  stand.innerHTML = `<div class="stand-meta" role="tablist" aria-label="${th.stand}">${DIRS.map((dir) => {
    const free = unlockedCardIds(inst, dir, u[dir]).size;
    return `<button type="button" role="tab" class="stand-tab" id="stand-${dir}" aria-controls="stand-panel" data-dir="${dir}">
      <span class="name">${tr.dir[dir]}</span><span class="fig">${free}</span><span class="of">${tr.free(free, totals[dir]).replace(`${free} `, "")}</span></button>`;
  }).join("")}<span class="meta" data-stand-target></span></div>
    <div role="tabpanel" id="stand-panel" class="stand-panel"></div>
    <div class="stand-cta"><a class="button primary" href="#/karten">${th.continue}</a></div>`;
  const tabEls = [...stand.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const panel = stand.querySelector<HTMLElement>("[role=tabpanel]")!;
  const showDir = (dir: Direction, focus = false) => {
    standDir = dir;
    for (const b of tabEls) {
      const on = b.dataset.dir === dir;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    stand.querySelector("[data-stand-target]")!.textContent = `${tr.target} ${secs(settings.targetMs[dir], 1)}`;
    panel.dataset.dir = dir;
    panel.setAttribute("aria-labelledby", `stand-${dir}`);
    popup.hide();
    panel.replaceChildren(
      renderFretboard(inst, {
        marks: heatMarks(inst, dir, app.state),
        onMarkHover: (m, ev) => (m ? popup.show(ev, `${dir}:${m.string}:${m.fret}`, () => cardPopupHtml(inst, dir, m, app.state)) : popup.hide()),
      }),
    );
  };
  for (const b of tabEls) {
    b.addEventListener("click", () => showDir(b.dataset.dir as Direction));
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const i = DIRS.indexOf(b.dataset.dir as Direction);
      showDir(DIRS[(i + (e.key === "ArrowRight" ? 1 : DIRS.length - 1)) % DIRS.length], true);
    });
  }
  showDir(standDir);
  renderPractice(root.querySelector<HTMLElement>("[data-practice]")!, app.state.practice.log);

  // keys 1–4 jump into the modes; one listener only, even when the page re-renders itself
  homeKeys?.();
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || (e.target as HTMLElement)?.closest?.("input, select")) return;
    const route = TOOL_ROUTES[Number(e.key) - 1];
    if (route) location.hash = `#/${route}`;
  };
  window.addEventListener("keydown", onKey);
  homeKeys = () => window.removeEventListener("keydown", onKey);

  const relocalize = () => {
    setLocale(settings);
    app.save();
    app.onLocale?.();
    homePage(root, app);
  };
  root.querySelector<HTMLSelectElement>("[data-lang]")!.addEventListener("change", (e) => {
    settings.lang = (e.target as HTMLSelectElement).value as typeof settings.lang;
    relocalize();
  });
  root.querySelector<HTMLSelectElement>("[data-theme-pick]")!.addEventListener("change", (e) => {
    settings.theme = (e.target as HTMLSelectElement).value as typeof settings.theme;
    applyTheme(settings.theme);
    app.save();
  });
  root.querySelector<HTMLSelectElement>("[data-naming]")!.addEventListener("change", (e) => {
    settings.naming = (e.target as HTMLSelectElement).value as typeof settings.naming;
    relocalize();
  });

  return () => {
    homeKeys?.();
    homeKeys = undefined;
  };
};

/** Today, the last 7 days as stacked bars per tool, and the split for those 7 days. */
function renderPractice(el: HTMLElement, log: Interval[]) {
  const tp = t().tracker;
  const now = Date.now();
  const days = lastDays(log, 7, now);
  const week = totalsByTool(log, days[0].from, now + 1);
  el.innerHTML = `<div class="practice-head"><h3><a href="#/fortschritt/zeit">${tp.title}</a></h3>
      <span class="practice-sum">${tp.today} <strong data-p-today>${durationText(sumMs(days[6].totals))}</strong> · ${tp.week} <strong data-p-week>${durationText(sumMs(week))}</strong></span></div>
    ${dayBars(days)}
    <div class="split" data-p-split>${toolSplit(week)}</div>`;
}
