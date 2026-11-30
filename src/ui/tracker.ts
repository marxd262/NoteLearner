import {
  clockMs, dayStart, IDLE_MS, pauseAuto, pauseClock, ping, resetClock, setTimer, splitClocks, startClock, tickTimer,
  type Tool, totalsByTool,
} from "../core/practice";
import type { App } from "../main";
import { durationText } from "./fmt";
import { t } from "./i18n";

const SAVE_EVERY_MS = 30_000;
const PRESETS = [5, 10, 15, 20];

/** "mm:ss", or "h:mm:ss" from one hour on. */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// line icons (16px, 1.5 stroke), drawn in the text colour
const icon = (d: string) =>
  `<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  stopwatch: icon(`<circle cx="8" cy="9" r="5"/><path d="M8 9V6.5M6.5 2h3M12 4.5l1-1"/>`),
  timer: icon(`<path d="M4 2h8M4 14h8M5 2c0 3 6 3 6 6s-6 3-6 6M11 2c0 3-6 3-6 6s6 3 6 6"/>`),
  play: icon(`<path d="M5 3.5v9l7-4.5z"/>`),
  pause: icon(`<path d="M5.5 3.5v9M10.5 3.5v9"/>`),
  reset: icon(`<path d="M3 8a5 5 0 1 0 1.5-3.5M3 2.5V5h2.5"/>`),
  down: icon(`<path d="M4 6l4 4 4-4"/>`),
  up: icon(`<path d="M4 10l4-4 4 4"/>`),
};

/** Floating practice-time bar shared by all pages. */
export function mountTracker(app: Pick<App, "state" | "save">, tool: () => Tool) {
  const tr = t().tracker;
  const el = document.createElement("div");
  el.className = "tracker";
  el.setAttribute("role", "region");
  el.setAttribute("aria-label", tr.title);
  document.body.appendChild(el);
  const p = () => app.state.practice;
  const cfg = () => app.state.settings.tracker;
  let audio: AudioContext | undefined;

  el.innerHTML = `
    <button type="button" class="tk-auto" data-auto title="${tr.autoTitle}"><span class="tk-dot"></span>${tr.auto}<span class="tk-time tk-auto-time" data-auto-time></span></button>
    <span class="tk-today"><span class="tk-label">${tr.today}</span> <span data-today></span></span>
    <span class="tk-sep"></span>
    <span class="tk-group" title="${tr.stopwatch}">${ICONS.stopwatch}<span class="tk-time" data-sw></span>
      <button type="button" class="tk-btn" data-sw-toggle aria-label="${tr.stopwatch}: ${tr.startPause}"></button>
      <button type="button" class="tk-btn" data-sw-reset aria-label="${tr.stopwatch}: ${tr.reset}">${ICONS.reset}</button></span>
    <span class="tk-sep"></span>
    <span class="tk-group" title="${tr.timer}">${ICONS.timer}<span class="tk-time" data-tm></span>
      <span class="tk-presets" data-presets>${PRESETS.map((m) => `<button type="button" class="tk-preset" data-preset="${m}">${m}</button>`).join("")}</span>
      <button type="button" class="tk-btn" data-tm-toggle aria-label="${tr.timer}: ${tr.startPause}"></button>
      <button type="button" class="tk-btn" data-tm-reset aria-label="${tr.timer}: ${tr.reset}">${ICONS.reset}</button></span>
    <button type="button" class="tk-btn tk-fold" data-collapse></button>
    <span class="tk-pill"><span class="tk-dot"></span><span data-pill></span></span>`;
  const $ = <T extends Element>(sel: string) => el.querySelector<T>(sel)!;

  function chime() {
    if (!audio) return;
    const now = audio.currentTime;
    [0, 0.25].forEach((d, i) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      o.frequency.value = i ? 1175 : 880;
      g.gain.setValueAtTime(0.4, now + d);
      g.gain.exponentialRampToValueAtTime(0.001, now + d + 0.4);
      o.connect(g).connect(audio!.destination);
      o.start(now + d);
      o.stop(now + d + 0.4);
    });
  }

  function render() {
    const now = Date.now();
    if (tickTimer(p(), now, tool())) {
      chime();
      el.classList.remove("flash");
      void el.offsetWidth; // restart the animation if it is still running
      el.classList.add("flash");
      app.save();
    }
    const today = Object.values(totalsByTool(p().log, dayStart(now), now + 1)).reduce((a, b) => a + b, 0);
    const last = p().autoOpen !== null ? p().log[p().autoOpen!] : undefined;
    const live = cfg().auto && !!last && now - last.end <= IDLE_MS;
    el.classList.toggle("live", live);
    // the phase being counted right now, ticking like the stopwatch
    const autoText = live ? clockText(now - last!.start) : "";
    $("[data-auto-time]").textContent = autoText;
    el.classList.toggle("auto-off", !cfg().auto);
    el.classList.toggle("collapsed", cfg().collapsed);
    $("[data-today]").textContent = durationText(today);
    // a running clock is what you glance at; otherwise the total for today
    const running = [
      autoText,
      p().stopwatch.since !== null && ICONS.stopwatch + clockText(clockMs(p().stopwatch, now)),
      p().timer.since !== null && ICONS.timer + clockText(p().timer.duration - clockMs(p().timer, now)),
    ].filter(Boolean);
    $("[data-pill]").innerHTML = running.length ? running.join(" · ") : `${durationText(today)} ${tr.todayShort}`;
    $("[data-sw]").textContent = clockText(clockMs(p().stopwatch, now));
    $("[data-sw-toggle]").innerHTML = p().stopwatch.since !== null ? ICONS.pause : ICONS.play;
    const tm = p().timer;
    $("[data-tm]").textContent = clockText(tm.duration - clockMs(tm, now));
    $("[data-tm-toggle]").innerHTML = tm.since !== null ? ICONS.pause : ICONS.play;
    $<HTMLElement>("[data-presets]").hidden = tm.since !== null;
    $("[data-collapse]").innerHTML = cfg().collapsed ? ICONS.up : ICONS.down;
    $("[data-collapse]").setAttribute("aria-label", cfg().collapsed ? tr.expand : tr.collapse);
  }

  /** Write running clocks into the log and save. */
  // only write when something changed: an idle tab must not overwrite a tab you are practising in
  let dirty = false;
  function persist() {
    const running = p().stopwatch.since !== null || p().timer.since !== null;
    if (!running && !dirty) return;
    const now = Date.now();
    splitClocks(p(), now, tool());
    p().lastSeen = now;
    dirty = false;
    app.save();
  }

  const act = (fn: () => void) => () => {
    fn();
    app.save();
    render();
  };
  $("[data-auto]").addEventListener("click", act(() => (cfg().auto = !cfg().auto)));
  $("[data-collapse]").addEventListener("click", act(() => {
    cfg().collapsed = !cfg().collapsed;
    el.classList.remove("peek");
  }));
  $("[data-sw-toggle]").addEventListener("click", act(() => {
    const sw = p().stopwatch;
    if (sw.since === null) startClock(sw, Date.now());
    else pauseClock(p(), "stopwatch", Date.now(), tool());
  }));
  $("[data-sw-reset]").addEventListener("click", act(() => resetClock(p(), "stopwatch", Date.now(), tool())));
  el.querySelectorAll<HTMLElement>("[data-preset]").forEach((b) =>
    b.addEventListener("click", act(() => {
      pauseClock(p(), "timer", Date.now(), tool());
      setTimer(p(), Number(b.dataset.preset) * 60_000);
    })),
  );
  $("[data-tm-toggle]").addEventListener("click", act(() => {
    const tm = p().timer;
    if (tm.since !== null) return pauseClock(p(), "timer", Date.now(), tool());
    if (tm.duration - tm.acc <= 0) setTimer(p(), (tm.duration || 10 * 60_000));
    if (typeof AudioContext !== "undefined") audio ??= new AudioContext(); // created on a click, so it may play later
    startClock(p().timer, Date.now());
  }));
  $("[data-tm-reset]").addEventListener("click", act(() => {
    resetClock(p(), "timer", Date.now(), tool());
  }));
  el.addEventListener("animationend", () => el.classList.remove("flash"));
  el.addEventListener("mouseenter", () => cfg().collapsed && el.classList.add("peek"));
  el.addEventListener("mouseleave", () => el.classList.remove("peek"));

  const onHide = () => document.visibilityState === "hidden" && persist();
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", persist);
  const tick = setInterval(render, 1000);
  const saver = setInterval(persist, SAVE_EVERY_MS);
  render();

  return {
    /** Activity in the current tool (answer, beat …); counts only with auto tracking on. */
    ping() {
      if (!cfg().auto) return;
      ping(p(), Date.now(), tool());
      dirty = true;
      render();
    },
    /** Call before switching pages: running clocks are booked to the tool being left. */
    route(prev: Tool) {
      const now = Date.now();
      pauseAuto(p(), now); // a new tool starts a new phase
      splitClocks(p(), now, prev);
      dirty = true;
      render();
    },
    /** An explicit pause (Space, Esc, metronome stopped): stop counting now. */
    pauseAuto() {
      pauseAuto(p(), Date.now());
      dirty = true;
      render();
    },
    render,
    destroy() {
      clearInterval(tick);
      clearInterval(saver);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", persist);
      void audio?.close();
      el.remove();
    },
  };
}
