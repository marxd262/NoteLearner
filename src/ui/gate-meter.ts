/** Level bar with a draggable noise gate: what lies left of the gate is ignored. Shared by Karten and the test page. */

const SCALE_MIN = -60; // the bar shows −60 … 0 dBFS
export const GATE_MIN = -80;
export const GATE_MAX = -10;

const pct = (db: number) => Math.max(0, Math.min(1, (db - SCALE_MIN) / -SCALE_MIN)) * 100;
const clampGate = (db: number) => Math.max(GATE_MIN, Math.min(GATE_MAX, Math.round(db)));
const fmt = (n: number) => `${Math.round(n * 100) / 100}%`;

const ARIA_EVERY_MS = 250; // screen readers get the level a few times a second, not every frame

export function createGateMeter(opts: { gateDb: number; label: string; levelLabel: string; onGate: (db: number, done: boolean) => void }) {
  const el = document.createElement("div");
  el.className = "gmeter";
  el.innerHTML = `<div class="gmeter-track"><div class="gmeter-fill" role="meter" aria-label="${opts.levelLabel}" aria-valuemin="${SCALE_MIN}" aria-valuemax="0"></div>
    <div class="gmeter-gate" role="slider" tabindex="0" aria-label="${opts.label}" aria-valuemin="${GATE_MIN}" aria-valuemax="${GATE_MAX}"></div></div>`;
  const track = el.querySelector<HTMLElement>(".gmeter-track")!;
  const fill = el.querySelector<HTMLElement>(".gmeter-fill")!;
  const handle = el.querySelector<HTMLElement>(".gmeter-gate")!;
  let gate = clampGate(opts.gateDb);
  let level = -Infinity;
  let dragging: number | null = null; // pointer id while dragging
  let ariaAt = -Infinity;

  const renderFill = () => {
    const l = pct(level);
    fill.style.width = fmt(l);
    // the part of the level under the gate is pale: --g is where the gate sits inside the fill
    fill.style.setProperty("--g", l <= pct(gate) ? "100%" : fmt((pct(gate) / l) * 100));
  };
  const setGate = (db: number) => {
    gate = clampGate(db);
    handle.style.left = fmt(pct(gate));
    handle.setAttribute("aria-valuenow", String(gate));
    handle.setAttribute("aria-valuetext", `${gate < 0 ? "−" : ""}${Math.abs(gate)} dB`);
    renderFill();
  };
  const fromX = (clientX: number) => {
    const r = track.getBoundingClientRect();
    return clampGate(((clientX - r.left) / Math.max(1, r.width)) * -SCALE_MIN + SCALE_MIN);
  };
  const move = (db: number, done: boolean) => {
    setGate(db);
    opts.onGate(gate, done);
  };

  track.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection and no focus change while dragging
    dragging = e.pointerId;
    track.setPointerCapture?.(e.pointerId);
    handle.focus?.();
    move(fromX(e.clientX), false);
  });
  track.addEventListener("pointermove", (e) => {
    if (dragging === e.pointerId) move(fromX(e.clientX), false);
  });
  const release = (e: PointerEvent) => {
    if (dragging !== e.pointerId) return;
    dragging = null;
    move(fromX(e.clientX), true);
  };
  track.addEventListener("pointerup", release);
  track.addEventListener("pointercancel", (e) => {
    if (dragging !== e.pointerId) return;
    dragging = null;
    move(gate, true); // a cancelled drag keeps the last gate; its coordinates may be (0,0)
  });
  handle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 6 : 1;
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp" ? gate + step
      : e.key === "ArrowLeft" || e.key === "ArrowDown" ? gate - step
      : e.key === "Home" ? GATE_MIN
      : e.key === "End" ? GATE_MAX
      : null;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation(); // arrows here move the gate, nothing else on the page
    move(next, true);
  });

  setGate(gate);
  return {
    el,
    setLevel(db: number) {
      level = db;
      renderFill();
      const now = Date.now();
      if (now - ariaAt >= ARIA_EVERY_MS) {
        ariaAt = now;
        fill.setAttribute("aria-valuenow", String(Math.round(Math.max(SCALE_MIN, Math.min(0, db)))));
      }
    },
    setGate,
  };
}
