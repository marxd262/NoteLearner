import { cardIdFor, type Direction, type Position, targetFor, unlockOrder, type ZoneCard } from "../core/cards";
import { historySeries } from "../core/history";
import { type Instrument, pitchClass, stringNumber } from "../core/instrument";
import { type CardStats, cardTimeMs, confidence } from "../core/stats";
import { type AppState, getUnlocked } from "../core/store";
import { unlockedCardIds, unlockedZoneIds } from "../core/unlock";
import { lineChart } from "./chart";
import { num, secs } from "./fmt";
import { label, t } from "./i18n";
import type { Mark } from "./fretboard";

export const UNSEEN = "#d9d2c4"; // unlocked but never answered: pearl, not "bad"
export const LOCKED = "rgba(237, 230, 218, 0.22)"; // unlit pearl on the rosewood

/** 0 → red, ≥1 → green. */
export const heat = (c: number) => `hsl(${Math.round(Math.min(1, c) * 130)} 60% 50%)`;

export function heatMarks(inst: Instrument, dir: Direction, state: AppState): Mark[] {
  const ids = unlockedCardIds(inst, dir, getUnlocked(state, inst)[dir]);
  const target = state.settings.targetMs[dir];
  return unlockOrder(inst).map((p) => {
    const cardId = cardIdFor(inst, dir, p);
    return {
      ...p,
      cardId,
      kind: "heat",
      locked: !ids.has(cardId),
      color: !ids.has(cardId) ? LOCKED : state.cards[cardId]?.attempts.length ? heat(confidence(state.cards[cardId], target)) : UNSEEN,
    };
  });
}

function ago(ts: number, now: number): string {
  const days = Math.floor((now - ts) / 86_400_000);
  const p = t().popup;
  return days <= 0 ? p.today : days === 1 ? p.yesterday : p.daysAgo(days);
}

export function cardPopupHtml(inst: Instrument, dir: Direction, pos: Position, state: AppState, now = Date.now()): string {
  const id = cardIdFor(inst, dir, pos);
  const s = state.cards[id];
  const target = state.settings.targetMs[dir];
  const unlocked = unlockedCardIds(inst, dir, getUnlocked(state, inst)[dir]).has(id);
  const tr = t();
  const note = label(pitchClass(inst, pos.string, pos.fret), "sharp");
  const head = `<strong>${note}</strong> · ${tr.stringFret(stringNumber(inst, pos.string), pos.fret)} · ${tr.dir[dir]}${
    unlocked ? "" : ` · ${tr.popup.locked}`
  }`;
  // name → position is one card per string and note, so 0 and 12 share it and light up together
  const others = unlockOrder(inst).filter((p) => p.string === pos.string && p.fret !== pos.fret && cardIdFor(inst, dir, p) === id).map((p) => p.fret);
  return detailsHtml(others.length ? `${head}<br><span class="popup-also">${tr.popup.alsoFret(others)}</span>` : head, s, target, now);
}

/** Popup for a zone card ("B · frets 3–6"). */
export function zonePopupHtml(inst: Instrument, card: ZoneCard, state: AppState, now = Date.now()): string {
  const tr = t();
  const unlocked = unlockedZoneIds(inst, getUnlocked(state, inst).name2pos).has(card.id);
  const head = `<strong>${label(card.pc, "sharp")}</strong> · ${tr.session.zoneRange(card.from, card.to)} · ${tr.session.kinds.zone}${
    unlocked ? "" : ` · ${tr.popup.locked}`
  }`;
  return detailsHtml(head, state.cards[card.id], targetFor(card, state.settings.targetMs), now);
}

function detailsHtml(head: string, s: CardStats | undefined, target: number, now: number): string {
  const tr = t();
  if (!s?.attempts.length) return `<div>${head}</div><div>${tr.popup.noAttempts}</div>`;
  const h = historySeries(s, target);
  const played = s.attempts.filter((a) => a.input === "guitar").length;
  const marks = { shape: h.map((p) => (p.guitar ? ("diamond" as const) : ("dot" as const))), ring: h.map((p) => p.corrected) };
  return `<div>${head}</div>
<div>${tr.confidence} ${num(confidence(s, target), 2)} · ${tr.popup.time} ${secs(cardTimeMs(s, target)!)} · ${played ? tr.popup.attemptsPlayed(s.total, played) : `${tr.popup.attempts}: ${s.total}`} · ${tr.popup.errors} ${Math.round(
    (s.wrong / Math.max(1, s.total)) * 100,
  )} % · ${tr.popup.last} ${ago(s.attempts.at(-1)!.ts, now)}</div>
${lineChart(h.map((p) => p.ms), { ref: target, bad: h.map((p) => !p.correct), ...marks, fmt: (v) => secs(v), title: tr.popup.chartTime })}
${lineChart(h.map((p) => p.conf), { ref: 1, ...marks, fmt: (v) => num(v, 2), title: tr.confidence })}`;
}

/** Below-right of the mouse; flips above near the bottom; always inside the viewport. */
export function popupPos(x: number, y: number, w: number, h: number, vw: number, vh: number) {
  const left = Math.max(0, Math.min(x + 14, vw - w - 4));
  const top = y + 14 + h <= vh ? y + 14 : Math.max(0, y - 14 - h);
  return { left, top };
}

export function attachPopup(host: HTMLElement) {
  const el = document.createElement("div");
  el.className = "popup";
  el.hidden = true;
  host.appendChild(el);
  let shownKey = "";
  return {
    /** render() runs only when the hovered mark (key) changes; moving within it just repositions. */
    show(ev: MouseEvent, key: string, render: () => string) {
      if (key !== shownKey || el.hidden) el.innerHTML = render();
      shownKey = key;
      el.hidden = false;
      const p = popupPos(ev.clientX, ev.clientY, el.offsetWidth || 290, el.offsetHeight || 260, window.innerWidth, window.innerHeight);
      el.style.left = `${p.left}px`;
      el.style.top = `${p.top}px`;
    },
    hide() {
      el.hidden = true;
    },
  };
}
