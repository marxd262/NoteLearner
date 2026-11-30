export type Tool = "karten" | "drill" | "weak" | "other";
export const TOOLS: Tool[] = ["karten", "drill", "weak", "other"];
export type Interval = { start: number; end: number; tool: Tool; id?: number }; // id: IndexedDB record
export type Clock = { acc: number; since: number | null };
export type Practice = {
  log: Interval[];
  stopwatch: Clock;
  timer: Clock & { duration: number };
  lastSeen: number; // last save; clocks older than RESUME_MS are not continued after a reload
  autoOpen: number | null; // index of the auto-tracked phase that pings may extend
};

export const IDLE_MS = 15_000;
export const RESUME_MS = 5 * 60_000;
const MERGE_GAP_MS = 1000;

export function emptyPractice(): Practice {
  return { log: [], stopwatch: { acc: 0, since: null }, timer: { acc: 0, since: null, duration: 0 }, lastSeen: 0, autoOpen: null };
}

/** Append, or extend the last entry when it is the same tool and touches/overlaps. */
function commit(p: Practice, iv: Interval) {
  if (iv.end <= iv.start) return;
  const last = p.log.at(-1);
  if (last && last.tool === iv.tool && iv.start <= last.end + MERGE_GAP_MS && iv.end >= last.start) {
    last.start = Math.min(last.start, iv.start);
    last.end = Math.max(last.end, iv.end);
  } else p.log.push({ ...iv });
}

/** Activity in a tool: extends the open phase if within IDLE_MS, otherwise starts a new one. */
export function ping(p: Practice, now: number, tool: Tool): void {
  const open = p.autoOpen !== null ? p.log[p.autoOpen] : undefined;
  if (open && open.tool === tool && now - open.end <= IDLE_MS) {
    open.end = Math.max(open.end, now);
    return;
  }
  p.log.push({ start: now, end: now, tool });
  p.autoOpen = p.log.length - 1;
}

/** The user paused or left the tool: close the open phase now (idle time beyond IDLE_MS never counts). */
export function pauseAuto(p: Practice, now: number): void {
  const open = p.autoOpen !== null ? p.log[p.autoOpen] : undefined;
  if (open && now - open.end <= IDLE_MS) open.end = Math.max(open.end, now);
  p.autoOpen = null;
}

/** Delete a logged phase. Indices shift, so no auto phase stays open. */
export function removeEntry(p: Practice, iv: Interval): void {
  p.log = p.log.filter((x) => x !== iv);
  p.autoOpen = null;
}

/** Change a logged phase in place (keeps its database id). */
export function updateEntry(p: Practice, iv: Interval, next: { start: number; end: number; tool: Tool }): void {
  if (!(next.end > next.start)) throw new Error("end must be after start");
  iv.start = next.start;
  iv.end = next.end;
  iv.tool = next.tool;
  p.autoOpen = null;
}

export const clockMs = (c: Clock, now: number) => c.acc + (c.since !== null ? now - c.since : 0);

export function startClock(c: Clock, now: number): void {
  if (c.since === null) c.since = now;
}

export function pauseClock(p: Practice, which: "stopwatch" | "timer", now: number, tool: Tool): void {
  const c = p[which];
  if (c.since === null) return;
  commit(p, { start: c.since, end: now, tool });
  c.acc += now - c.since;
  c.since = null;
}

export function resetClock(p: Practice, which: "stopwatch" | "timer", now: number, tool: Tool): void {
  pauseClock(p, which, now, tool);
  p[which].acc = 0;
}

/** Write running clocks into the log up to `now` (on tool change and before saving). */
export function splitClocks(p: Practice, now: number, tool: Tool): void {
  for (const c of [p.stopwatch, p.timer]) {
    if (c.since === null) continue;
    commit(p, { start: c.since, end: now, tool });
    c.acc += now - c.since;
    c.since = now;
  }
}

export function setTimer(p: Practice, duration: number): void {
  p.timer = { acc: 0, since: null, duration };
}

/** True exactly once, when a running timer reaches its duration. */
export function tickTimer(p: Practice, now: number, tool: Tool): boolean {
  const t = p.timer;
  if (t.since === null || clockMs(t, now) < t.duration) return false;
  pauseClock(p, "timer", t.since + (t.duration - t.acc), tool);
  return true;
}

export function restore(p: Practice, now: number): void {
  if (now - p.lastSeen <= RESUME_MS) return;
  for (const c of [p.stopwatch, p.timer]) {
    if (c.since === null) continue;
    c.acc += Math.max(0, p.lastSeen - c.since);
    c.since = null;
  }
  p.autoOpen = null;
}

export function unionMs(ivs: { start: number; end: number }[]): number {
  const s = [...ivs].sort((a, b) => a.start - b.start);
  let total = 0;
  let cur: { start: number; end: number } | null = null;
  for (const iv of s) {
    if (cur && iv.start <= cur.end) cur.end = Math.max(cur.end, iv.end);
    else {
      if (cur) total += cur.end - cur.start;
      cur = { ...iv };
    }
  }
  return total + (cur ? cur.end - cur.start : 0);
}

export function totalsByTool(log: Interval[], from: number, to: number): Record<Tool, number> {
  const out = { karten: 0, drill: 0, weak: 0, other: 0 } as Record<Tool, number>;
  for (const tool of TOOLS) {
    const clipped = log
      .filter((i) => i.tool === tool && i.end > from && i.start < to)
      .map((i) => ({ start: Math.max(i.start, from), end: Math.min(i.end, to) }));
    out[tool] = unionMs(clipped);
  }
  return out;
}

/** Local midnight of the day containing ts. */
export function dayStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
