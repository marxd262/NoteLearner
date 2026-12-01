import { buildCards, cardIdFor, type Direction, targetFor, unlockOrder, type ZoneCard, ZONES } from "../core/cards";
import { INSTRUMENTS, pitchClass, stringNumber } from "../core/instrument";
import { dayStart, type Interval, removeEntry, type Tool, TOOLS, totalsByTool, updateEntry } from "../core/practice";
import { confidence, isSeated } from "../core/stats";
import { getUnlocked } from "../core/store";
import { unlockedCardIds, unlockedZoneIds } from "../core/unlock";
import type { Page } from "../main";
import { durationText, secs } from "./fmt";
import { label, t } from "./i18n";
import { ICON } from "./icons";
import { renderFretboard } from "./fretboard";
import { attachPopup, cardPopupHtml, heat, heatMarks, LOCKED, UNSEEN, zonePopupHtml } from "./heat";
import { dayBars, lastDays, sumMs, toolSplit } from "./practice-view";

const TABS = [["notes", "#/fortschritt"], ["time", "#/fortschritt/zeit"], ["data", "#/fortschritt/daten"], ["guitar", "#/fortschritt/gitarre"]] as const;
const PAGE_SIZE_DAYS = 14;
let rerenderShown = 0; // days that were open before an edit re-rendered the page
const icon = (d: string) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON_EDIT = icon(`<path d="M10.5 2.5l3 3L6 13H3v-3z"/>`);
const ICON_DEL = icon(`<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 9h6l.5-9"/>`);

export function header(active: (typeof TABS)[number][0]): string {
  const tr = t();
  const name = { notes: tr.progress.tabNotes, time: tr.progress.tabTime, data: tr.progress.tabData, guitar: tr.progress.tabGuitar };
  return `<a class="back" href="#/">${ICON.arrowLeft} ${tr.back.replace("← ", "")}</a><h1>${tr.progress.title}</h1>
    <nav class="tabs" data-tabs>${TABS.map(([k, href]) => `<a href="${href}"${k === active ? ' aria-current="page"' : ""}>${name[k]}</a>`).join("")}</nav>`;
}

export const progressPage: Page = (root, app) => {
  const inst = INSTRUMENTS.find((i) => i.id === app.state.settings.instrumentId) ?? INSTRUMENTS[0];
  const order = unlockOrder(inst);
  const u = getUnlocked(app.state, inst);
  const stats = (id: string) => app.state.cards[id];
  const target = (d: Direction) => app.state.settings.targetMs[d];
  const tr = t();

  root.innerHTML = header("notes");
  const popup = attachPopup(root);

  for (const kind of ["pos2name", "text2name", "name2pos"] as const) {
    const h = document.createElement("h2");
    const timedBy: Direction = kind === "text2name" ? "pos2name" : kind; // text → name runs on the position → name target
    h.textContent = `${kind === "text2name" ? tr.session.kinds.text2name : tr.dir[kind]} · ${tr.target} ${secs(target(timedBy), 1)}`;
    const board = renderFretboard(inst, {
      marks: heatMarks(inst, kind, app.state),
      onMarkHover: (m, ev) => (m ? popup.show(ev, `${kind}:${m.string}:${m.fret}`, () => cardPopupHtml(inst, kind, m, app.state)) : popup.hide()),
    });
    root.append(h, board);
  }

  const zoneIds = unlockedZoneIds(inst, u.name2pos);
  const zones = buildCards(inst).filter((c): c is ZoneCard => c.dir === "zone");
  const zh = document.createElement("h2");
  zh.textContent = `${tr.session.kinds.zone} · ${tr.session.zonesFree(zoneIds.size, zones.length)}`;
  const zt = document.createElement("table");
  zt.className = "zone-table";
  zt.setAttribute("data-zones", "");
  zt.innerHTML = `<thead><tr><th></th>${ZONES.map(([a, b]) => `<th>${a}–${b}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: 12 }, (_, pc) =>
    `<tr><th>${label(pc, "sharp")}</th>${ZONES.map((_, zi) => {
      const c = zones.find((z) => z.pc === pc && z.zone === zi);
      if (!c) return "<td></td>";
      const s = stats(c.id);
      const color = !zoneIds.has(c.id) ? LOCKED : s?.attempts.length ? heat(confidence(s, targetFor(c, app.state.settings.targetMs))) : UNSEEN;
      return `<td><span class="zone-cell" data-zone-card="${c.id}" style="background:${color}"></span></td>`;
    }).join("")}</tr>`).join("")}</tbody>`;
  zt.querySelectorAll<HTMLElement>("[data-zone-card]").forEach((cell) => {
    const c = zones.find((z) => z.id === cell.dataset.zoneCard)!;
    cell.addEventListener("mouseenter", (ev) => popup.show(ev, c.id, () => zonePopupHtml(inst, c, app.state)));
    cell.addEventListener("mousemove", (ev) => popup.show(ev, c.id, () => zonePopupHtml(inst, c, app.state)));
    cell.addEventListener("mouseleave", () => popup.hide());
  });
  root.append(zh, zt);

  // Alle Stellen: one cell per note, like the zone cells
  const allIds = unlockedZoneIds(inst, u.name2pos, "allnote");
  const alls = buildCards(inst).filter((c): c is ZoneCard => c.dir === "allnote");
  const ah = document.createElement("h2");
  ah.textContent = `${tr.session.kinds.allnote} · ${tr.free(allIds.size, alls.length)}`;
  const at = document.createElement("table");
  at.className = "zone-table";
  at.setAttribute("data-allnotes", "");
  const cell = (c: ZoneCard) => {
    const s = stats(c.id);
    const color = !allIds.has(c.id) ? LOCKED : s?.attempts.length ? heat(confidence(s, targetFor(c, app.state.settings.targetMs))) : UNSEEN;
    return `<td><span class="zone-cell" data-allnote-card="${c.id}" style="background:${color}"></span></td>`;
  };
  at.innerHTML = `<thead><tr>${alls.map((c) => `<th>${label(c.pc, "sharp")}</th>`).join("")}</tr></thead><tbody><tr>${alls.map(cell).join("")}</tr></tbody>`;
  at.querySelectorAll<HTMLElement>("[data-allnote-card]").forEach((el) => {
    const c = alls.find((z) => z.id === el.dataset.allnoteCard)!;
    el.addEventListener("mouseenter", (ev) => popup.show(ev, c.id, () => zonePopupHtml(inst, c, app.state)));
    el.addEventListener("mousemove", (ev) => popup.show(ev, c.id, () => zonePopupHtml(inst, c, app.state)));
    el.addEventListener("mouseleave", () => popup.hide());
  });
  root.append(ah, at);

  const status = (dir: Direction, i: number) => {
    const id = cardIdFor(inst, dir, order[i]);
    if (!unlockedCardIds(inst, dir, u[dir]).has(id)) return `<td class="st-next">${tr.progress.upcoming}</td>`;
    return isSeated(stats(id), target(dir)) ? `<td class="st-done">${tr.progress.done}</td>` : `<td class="st-cur">${tr.progress.current}</td>`;
  };
  const h = document.createElement("h2");
  h.textContent = tr.progress.order;
  const table = document.createElement("table");
  table.setAttribute("data-order", "");
  table.innerHTML = `<thead><tr>${tr.progress.cols.map((c) => `<th>${c}</th>`).join("")}<th>${tr.dir.pos2name}</th><th>${tr.dir.name2pos}</th></tr></thead>
    <tbody>${order
      .map(
        (p, i) =>
          `<tr><td>${i + 1}</td><td>${stringNumber(inst, p.string)}</td><td>${p.fret}</td><td>${label(pitchClass(inst, p.string, p.fret), "sharp")}</td>${status("pos2name", i)}${status("name2pos", i)}</tr>`,
      )
      .join("")}</tbody>`;
  root.append(h, table);
};

/** Practice-time overview: totals, last 30 days, split per tool and every logged phase by day. */
export const practicePage: Page = (root, app) => {
  const tr = t();
  const tp = tr.tracker;
  const log = app.state.practice.log;
  const now = Date.now();
  root.innerHTML = header("time");
  if (!log.length) {
    root.insertAdjacentHTML("beforeend", `<div class="empty-state"><p class="empty">${tr.progress.empty}</p><a class="button primary" href="#/karten">${tr.progress.emptyAction}</a></div>`);
    return;
  }
  const days30 = lastDays(log, 30, now);
  const from = (n: number) => days30[30 - n].from;
  const total = (a: number) => durationText(sumMs(totalsByTool(log, a, now + 1)));
  const stats = { today: total(from(1)), d7: total(from(7)), d30: total(from(30)), all: total(0) } as Record<string, string>;
  const all = totalsByTool(log, 0, now + 1);
  const maxTool = Math.max(1, ...Object.values(all));
  const ranked = TOOLS.filter((k) => all[k]).sort((a, b) => all[b] - all[a]);

  root.insertAdjacentHTML("beforeend", `
    <section class="stats-row">${Object.keys(stats).map((k) => `<div class="stat"><span class="stat-label">${tr.progress.stats[k]}</span><span class="stat-fig" data-stat="${k}">${stats[k]}</span></div>`).join("")}</section>
    <section class="practice"><div class="practice-head"><h2>${tr.progress.last30}</h2></div>${dayBars(days30)}<div class="split">${toolSplit(totalsByTool(log, from(30), now + 1))}</div></section>
    <h2>${tr.progress.byTool}</h2>
    <section class="bytool" data-bytool>${ranked.map((k) => `<div class="bytool-row"><span>${tp.tools[k]} ${durationText(all[k])}</span><span class="bytool-bar"><span class="tool-${k}" style="width:${((all[k] / maxTool) * 100).toFixed(1)}%"></span></span></div>`).join("")}</section>
    <h2>${tr.progress.log}</h2>
    <section class="log" data-log></section>
    <p class="actions"><button type="button" data-older>${tr.progress.older}</button></p>`);

  // newest day first; each day lists its phases with start–end, tool and length
  const byDay = new Map<number, typeof log>();
  for (const iv of [...log].sort((a, b) => b.start - a.start)) {
    const d = dayStart(iv.start);
    byDay.set(d, [...(byDay.get(d) ?? []), iv]);
  }
  const dayKeys = [...byDay.keys()];
  const time = (ts: number) => new Date(ts).toLocaleTimeString(tr.locale, { hour: "2-digit", minute: "2-digit" });
  const logEl = root.querySelector<HTMLElement>("[data-log]")!;
  const olderBtn = root.querySelector<HTMLButtonElement>("[data-older]")!;
  let shown = 0;
  const keep = rerenderShown;
  rerenderShown = 0;
  // every rendered row knows its phase object; edits change it in place, deletes remove it from the log
  const rowIv: Interval[] = [];
  const pe = tr.progress.edit;
  const rowHtml = (e: Interval) => `<span class="log-time">${time(e.start)}–${time(e.end)}</span><span><span class="dot tool-${e.tool}"></span> ${tp.tools[e.tool]}</span><span class="log-len">${durationText(e.end - e.start)}</span>
    <span class="log-actions"><button type="button" class="icon-btn" data-edit aria-label="${pe.edit}" title="${pe.edit}">${ICON_EDIT}</button><button type="button" class="icon-btn" data-del aria-label="${pe.del}" title="${pe.del}">${ICON_DEL}</button></span>`;
  const hhmm = (ts: number) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const at = (day: number, v: string) => { const [h, m] = v.split(":").map(Number); const d = new Date(day); d.setHours(h, m, 0, 0); return d.getTime(); };
  const changed = () => {
    app.save();
    rerenderShown = shown;
    practicePage(root, app);
  };
  logEl.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest("button");
    const row = btn?.closest<HTMLElement>("[data-entry]");
    if (!btn || !row) return;
    const iv = rowIv[Number(row.dataset.i)];
    if (btn.hasAttribute("data-del")) {
      if (confirm(pe.confirmDelete(`${time(iv.start)}–${time(iv.end)} · ${tp.tools[iv.tool]} · ${durationText(iv.end - iv.start)}`))) {
        removeEntry(app.state.practice, iv);
        changed();
      }
    } else if (btn.hasAttribute("data-edit")) {
      row.innerHTML = `<span class="log-edit" data-edit-form>
        <input type="time" data-start value="${hhmm(iv.start)}" aria-label="${pe.start}"> – <input type="time" data-end value="${hhmm(iv.end)}" aria-label="${pe.end}">
        <select data-tool aria-label="${pe.tool}">${TOOLS.map((k) => `<option value="${k}"${k === iv.tool ? " selected" : ""}>${tp.tools[k]}</option>`).join("")}</select>
        <button type="button" class="primary" data-save>${pe.save}</button><button type="button" data-cancel>${pe.cancel}</button>
        <span class="log-error" data-edit-error role="alert"></span></span>`;
    } else if (btn.hasAttribute("data-cancel")) {
      row.innerHTML = rowHtml(iv);
    } else if (btn.hasAttribute("data-save")) {
      const day = dayStart(iv.start);
      const f = (sel: string) => row.querySelector<HTMLInputElement | HTMLSelectElement>(sel)!.value;
      try {
        updateEntry(app.state.practice, iv, { start: at(day, f("[data-start]")), end: at(day, f("[data-end]")), tool: f("[data-tool]") as Tool });
        changed();
      } catch {
        row.querySelector("[data-edit-error]")!.textContent = pe.badRange;
      }
    }
  });
  const more = () => {
    for (const d of dayKeys.slice(shown, shown + PAGE_SIZE_DAYS)) {
      const entries = byDay.get(d)!;
      const date = new Date(d).toLocaleDateString(tr.locale, { weekday: "short", day: "numeric", month: "numeric", year: "numeric" });
      logEl.insertAdjacentHTML("beforeend", `<div class="log-day"><div class="log-head"><span>${date}</span><span>${durationText(sumMs(totalsByTool(entries, d, d + 2 * 86_400_000)))}</span></div>
        ${entries.map((e) => `<div class="log-row" data-entry data-i="${rowIv.push(e) - 1}">${rowHtml(e)}</div>`).join("")}</div>`);
    }
    shown += PAGE_SIZE_DAYS;
    olderBtn.hidden = shown >= dayKeys.length;
  };
  olderBtn.addEventListener("click", more);
  more();
  while (shown < keep && shown < dayKeys.length) more(); // stay as far down as before an edit
};
