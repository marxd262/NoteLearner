import { CARD_KINDS, type CardKind, type Direction, unlockOrder } from "./cards";
import { GUITAR_6_STD, type Instrument, INSTRUMENTS, type Naming } from "./instrument";
import { type Clock, emptyPractice, type Practice, TOOLS } from "./practice";
import type { Attempt, CardStats } from "./stats";
import { initialUnlocked, type Unlocked } from "./unlock";

export type DrillSettings = {
  step: 1 | 2 | 3 | 4 | 5 | 6;
  bpm: number;
  stringOrder: "original" | "random";
  auto: boolean;
  autoCycles: number;
  autoSeconds: number;
  /** Step 1 with a metronome (otherwise own tempo). */
  step1Metronome: boolean;
};
export type AutoNext = { on: boolean; okMs: number; badMs: number };

export type Settings = {
  targetMs: Record<Direction, number> & { guitar: number };
  cardTypes: CardKind[]; // what is asked; at least one
  weakN: number;
  instrumentId: string;
  /** Which input answers in Karten and Weak Spots. */
  answerInput: "keyboard" | "guitar";
  /** Auto-advance after the evaluation, per input: on/off and the wait after a right/wrong answer. */
  autoNextBy: Record<"keyboard" | "guitar", AutoNext>;
  lang: "de" | "en";
  naming: Naming;
  tracker: { auto: boolean; collapsed: boolean };
  persistAsked: boolean;
  /** Karten and Weak Spots play the note of the place on answers (keyboard input only). */
  sound: boolean;
  theme: "system" | "light" | "dark";
  drill: DrillSettings;
  /** Audio input for the guitar test page (and later the guitar switch). channel is 1-based. */
  input: { deviceId: string | null; deviceLabel: string | null; channel: number; gateDb: number };
};
export type AppState = {
  version: 2;
  settings: Settings;
  unlocked: Record<string, Unlocked>;
  cards: Record<string, CardStats>;
  practice: Practice;
  lastExport: number | null;
};

export const STORAGE_KEY = "notelearner.v1";
export const STORAGE_LIMIT = 5_000_000;

/** The first language in the user's preference list that the app speaks (by primary subtag), else English. */
export function preferredLang(languages: readonly string[]): "de" | "en" {
  for (const l of languages) {
    const primary = l.toLowerCase().split("-")[0];
    if (primary === "de" || primary === "en") return primary;
  }
  return "en";
}

/** The browser's preferred languages, most wanted first; empty outside a browser. */
export function browserLanguages(): readonly string[] {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  return nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
}

export function defaultState(): AppState {
  return {
    version: 2,
    settings: {
      targetMs: { pos2name: 3000, name2pos: 3000, guitar: 5000 },
      cardTypes: ["pos2name", "name2pos"],
      weakN: 10,
      instrumentId: GUITAR_6_STD.id,
      answerInput: "keyboard",
      autoNextBy: { keyboard: { on: false, okMs: 800, badMs: 1500 }, guitar: { on: true, okMs: 1500, badMs: 4000 } },
      lang: preferredLang(browserLanguages()),
      naming: "en",
      tracker: { auto: true, collapsed: false },
      persistAsked: false,
      sound: true,
      theme: "system",
      drill: { step: 1, bpm: 40, stringOrder: "original", auto: false, autoCycles: 3, autoSeconds: 30, step1Metronome: false },
      input: { deviceId: null, deviceLabel: null, channel: 1, gateDb: -50 },
    },
    unlocked: { [GUITAR_6_STD.id]: initialUnlocked(GUITAR_6_STD) },
    cards: {},
    practice: emptyPractice(),
    lastExport: null,
  };
}

const isObj = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
/** One input's auto-advance; times 0.5–10 s. def.on carries an old settings.autoNext. */
function autoNextOf(v: unknown, def: AutoNext): AutoNext {
  const o = isObj(v) ? v : {};
  return {
    on: typeof o.on === "boolean" ? o.on : def.on,
    okMs: Math.round(num(o.okMs, def.okMs, 500, 10_000)),
    badMs: Math.round(num(o.badMs, def.badMs, 500, 10_000)),
  };
}
const num = (v: unknown, def: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
const oneOf = <T>(v: unknown, opts: readonly T[], def: T): T => (opts.includes(v as T) ? (v as T) : def);
const intArray = (v: unknown) => Array.isArray(v) && v.every((x) => Number.isInteger(x));

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const clock = (v: unknown): Clock =>
  isObj(v) && fin(v.acc) && v.acc >= 0 ? { acc: v.acc, since: fin(v.since) ? v.since : null } : { acc: 0, since: null };

/** Log stored as [start s, end s, tool index]; anything else is dropped. */
function normalizePractice(raw: unknown): Practice {
  const p = emptyPractice();
  if (!isObj(raw)) return p;
  if (Array.isArray(raw.log))
    for (const e of raw.log)
      if (Array.isArray(e) && fin(e[0]) && fin(e[1]) && e[1] >= e[0] && Number.isInteger(e[2]) && TOOLS[e[2]])
        p.log.push({ start: e[0] * 1000, end: e[1] * 1000, tool: TOOLS[e[2]] });
      // IndexedDB keeps phases as objects in ms, with their record id
      else if (isObj(e) && fin(e.start) && fin(e.end) && e.end >= e.start && TOOLS.includes(e.tool))
        p.log.push(fin(e.id) ? { start: e.start, end: e.end, tool: e.tool, id: e.id } : { start: e.start, end: e.end, tool: e.tool });
  p.stopwatch = clock(raw.stopwatch);
  const t = isObj(raw.timer) ? raw.timer : {};
  p.timer = { ...clock(t), duration: fin(t.duration) && t.duration >= 0 ? t.duration : 0 };
  p.lastSeen = fin(raw.lastSeen) ? raw.lastSeen : 0;
  return p; // autoOpen is not restored: a reload starts a new auto phase
}

/** cardTypes, or the older single "directions" setting it replaced. */
function cardTypesOf(s: Record<string, any>, def: CardKind[]): CardKind[] {
  const raw: unknown[] = Array.isArray(s.cardTypes)
    ? s.cardTypes
    : s.directions === "both" ? ["pos2name", "name2pos"] : s.directions ? [s.directions] : [];
  const kinds = CARD_KINDS.filter((k) => raw.includes(k));
  return kinds.length ? kinds : [...def];
}

/** Validate untrusted JSON (storage or import) and fill missing settings with defaults. */
export function normalizeState(raw: unknown): AppState | { error: string } {
  if (!isObj(raw) || (raw.version !== 1 && raw.version !== 2)) return { error: "badVersion" };
  if (!isObj(raw.settings) || !isObj(raw.unlocked) || !isObj(raw.cards))
    return { error: "missingParts" };
  const d = defaultState().settings;
  const s = raw.settings;
  const t = isObj(s.targetMs) ? s.targetMs : {};
  const dr = isObj(s.drill) ? s.drill : {};
  const inp = isObj(s.input) ? s.input : {};
  const settings: Settings = {
    targetMs: {
      pos2name: num(t.pos2name, d.targetMs.pos2name, 100, 30_000),
      name2pos: num(t.name2pos, d.targetMs.name2pos, 100, 30_000),
      guitar: num(t.guitar, d.targetMs.guitar, 100, 30_000),
    },
    cardTypes: cardTypesOf(s, d.cardTypes),
    weakN: Math.round(num(s.weakN, d.weakN, 5, 1000)),
    instrumentId: oneOf(s.instrumentId, INSTRUMENTS.map((i) => i.id), d.instrumentId),
    answerInput: oneOf(s.answerInput, ["keyboard", "guitar"] as const, d.answerInput),
    autoNextBy: {
      keyboard: autoNextOf(isObj(s.autoNextBy) ? s.autoNextBy.keyboard : undefined, { ...d.autoNextBy.keyboard, on: s.autoNext === true }),
      guitar: autoNextOf(isObj(s.autoNextBy) ? s.autoNextBy.guitar : undefined, d.autoNextBy.guitar),
    },
    lang: oneOf(s.lang, ["de", "en"] as const, d.lang),
    naming: oneOf(s.naming, ["en", "de", "solfege"] as const, d.naming),
    persistAsked: s.persistAsked === true,
    sound: typeof s.sound === "boolean" ? s.sound : d.sound,
    theme: oneOf(s.theme, ["system", "light", "dark"] as const, d.theme),
    tracker: {
      auto: typeof s.tracker?.auto === "boolean" ? s.tracker.auto : d.tracker.auto,
      collapsed: typeof s.tracker?.collapsed === "boolean" ? s.tracker.collapsed : d.tracker.collapsed,
    },
    drill: {
      step: oneOf(dr.step, [1, 2, 3, 4, 5, 6] as const, d.drill.step),
      bpm: Math.round(num(dr.bpm, d.drill.bpm, 30, 200)),
      stringOrder: oneOf(dr.stringOrder, ["original", "random"] as const, d.drill.stringOrder),
      auto: typeof dr.auto === "boolean" ? dr.auto : d.drill.auto,
      autoCycles: Math.round(num(dr.autoCycles, d.drill.autoCycles, 1, 10)),
      autoSeconds: Math.round(num(dr.autoSeconds, d.drill.autoSeconds, 5, 120)),
      step1Metronome: dr.step1Metronome === true,
    },
    input: {
      deviceId: typeof inp.deviceId === "string" ? inp.deviceId : null,
      deviceLabel: typeof inp.deviceLabel === "string" ? inp.deviceLabel : null,
      channel: Number.isInteger(inp.channel) && inp.channel >= 1 && inp.channel <= 32 ? inp.channel : d.input.channel,
      gateDb: Math.round(num(inp.gateDb, d.input.gateDb, -80, -10)),
    },
  };
  const unlocked: Record<string, Unlocked> = {};
  for (const inst of INSTRUMENTS) {
    const u = raw.unlocked[inst.id];
    if (!isObj(u)) continue;
    const size = unlockOrder(inst).length;
    const start = initialUnlocked(inst).pos2name;
    const clean = (v: unknown) =>
      [...new Set([...start, ...(intArray(v) ? (v as number[]) : []).filter((i) => i >= 0 && i < size)])].sort((a, b) => a - b);
    unlocked[inst.id] = { pos2name: clean(u.pos2name), name2pos: clean(u.name2pos) };
  }
  // v2 stores [ts in s, ms, 1|0]; v1 stored {ts, ms, correct}
  const toAttempt = (a: unknown): Attempt | null => {
    if (Array.isArray(a) && (a.length === 3 || a.length === 4) && Number.isFinite(a[0]) && Number.isFinite(a[1]) && (a[2] === 0 || a[2] === 1))
      return withFlags({ ts: a[0] * 1000, ms: a[1], correct: a[2] === 1 }, a[3] & 1 ? "guitar" : undefined, a[3] & 2 ? true : undefined);
    if (isObj(a) && Number.isFinite(a.ts) && Number.isFinite(a.ms) && typeof a.correct === "boolean")
      return withFlags({ ts: a.ts, ms: a.ms, correct: a.correct }, a.input === "guitar" ? "guitar" : undefined, a.corrected === true ? true : undefined);
    return null;
  };
  const cards: Record<string, CardStats> = {};
  for (const [id, c] of Object.entries(raw.cards))
    if (isObj(c) && Array.isArray(c.attempts)) {
      const attempts = c.attempts.map(toAttempt).filter((a): a is Attempt => a !== null);
      cards[id] = {
        attempts,
        total: Number.isFinite(c.total) ? c.total : attempts.length,
        wrong: Number.isFinite(c.wrong) ? c.wrong : attempts.filter((a: { correct: boolean }) => !a.correct).length,
        firstSeen: Number.isFinite(c.firstSeen) ? c.firstSeen : (attempts[0]?.ts ?? 0),
      };
    }
  const state: AppState = { version: 2, settings, unlocked, cards, practice: normalizePractice(raw.practice), lastExport: fin(raw.lastExport) ? raw.lastExport : null };
  for (const inst of INSTRUMENTS) getUnlocked(state, inst);
  return state;
}

export function loadState(storage: Storage, now: number): AppState {
  const text = storage.getItem(STORAGE_KEY);
  if (text === null) return defaultState();
  let parsed: AppState | { error: string };
  try {
    parsed = normalizeState(JSON.parse(text));
  } catch {
    parsed = { error: "JSON" };
  }
  if ("error" in parsed) {
    try {
      storage.setItem(`${STORAGE_KEY}.corrupt-${now}`, text); // never silently drop progress
    } catch {
      // storage full: start anyway, the corrupt text stays under the main key until the next save
    }
    return defaultState();
  }
  return parsed;
}

/** Adds the guitar flags only when set, so keyboard attempts keep their old shape. */
export function withFlags(a: Attempt, input: "guitar" | undefined, corrected: true | undefined): Attempt {
  return { ...a, ...(input ? { input } : {}), ...(corrected ? { corrected } : {}) };
}
const flagsOf = (a: Attempt) => (a.input === "guitar" ? 1 : 0) | (a.corrected ? 2 : 0);

/** Compact form: attempts as [ts in s, ms, 1|0] or [ts, ms, 1|0, flags] with flags 1 = guitar, 2 = corrected. */
export function serialize(state: AppState): string {
  return JSON.stringify(state, (key, v) =>
    key === "log" && Array.isArray(v)
      ? v.map((i: { start: number; end: number; tool: string }) => [Math.round(i.start / 1000), Math.round(i.end / 1000), TOOLS.indexOf(i.tool as never)])
      : key === "attempts" && Array.isArray(v)
      ? v.map((a: Attempt) => (flagsOf(a) ? [Math.round(a.ts / 1000), Math.round(a.ms), a.correct ? 1 : 0, flagsOf(a)] : [Math.round(a.ts / 1000), Math.round(a.ms), a.correct ? 1 : 0]))
      : v,
  );
}

/** Share of the quota used by this app: the state plus any other notelearner.* keys (e.g. corrupt backups). */
export function storageUsage(state: AppState, storage?: Storage): number {
  let other = 0;
  for (let i = 0; storage && i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k !== STORAGE_KEY && k.startsWith(STORAGE_KEY)) other += k.length + (storage.getItem(k)?.length ?? 0);
  }
  return (serialize(state).length + other) / STORAGE_LIMIT;
}

export function saveState(storage: Storage, state: AppState): void {
  storage.setItem(STORAGE_KEY, serialize(state));
}

export function exportJson(state: AppState): string {
  return serialize(state);
}

export function parseImport(text: string): AppState | { error: string } {
  try {
    return normalizeState(JSON.parse(text));
  } catch {
    return { error: "badJson" };
  }
}

export function getUnlocked(state: AppState, inst: Instrument): Unlocked {
  return (state.unlocked[inst.id] ??= initialUnlocked(inst));
}
