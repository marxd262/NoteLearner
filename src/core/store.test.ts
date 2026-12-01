import { afterEach, describe, expect, it, vi } from "vitest";
import { type AppState, defaultState, exportJson, loadState, parseImport, preferredLang, saveState, serialize, storageUsage } from "./store";

function mem(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("store", () => {
  it("returns defaults for empty storage", () => {
    expect(loadState(mem(), 0)).toEqual(defaultState());
  });
  it("round-trips through storage", () => {
    const st = defaultState();
    st.settings.targetMs.pos2name = 2500;
    const m = mem();
    saveState(m, st);
    expect(loadState(m, 0).settings.targetMs.pos2name).toBe(2500);
  });
  it("backs up corrupt data and starts fresh", () => {
    const bad = mem({ "notelearner.v1": "{kaputt" });
    expect(loadState(bad, 42)).toEqual(defaultState());
    expect(bad.getItem("notelearner.v1.corrupt-42")).toBe("{kaputt");
  });
  it("rejects invalid imports", () => {
    expect(parseImport("nope")).toHaveProperty("error");
    expect(parseImport(JSON.stringify({ version: 2 }))).toHaveProperty("error");
    expect(parseImport(JSON.stringify({ version: 1, settings: {}, unlocked: {}, cards: [] }))).toHaveProperty("error");
  });
  it("fills and clamps missing settings", () => {
    const partial = parseImport(JSON.stringify({ version: 1, settings: { weakN: 2 }, unlocked: {}, cards: {} })) as AppState;
    expect(partial.settings.weakN).toBe(5);
    expect(partial.settings.drill.bpm).toBe(40);
    expect(partial.settings.targetMs.name2pos).toBe(3000);
  });
  it("round-trips export/import", () => {
    const st = defaultState();
    expect(parseImport(exportJson(st))).toEqual(st);
  });
});

describe("store v2: full history, compact format", () => {
  const withAttempt = () => {
    const st = defaultState();
    st.cards["gtr6-std:pos2name:0:0"] = { attempts: [{ ts: 1764500000000, ms: 1234, correct: true }], total: 1, wrong: 0, firstSeen: 1764500000000 };
    return st;
  };
  it("serializes attempts as [s, ms, 1|0]", () => {
    expect(serialize(withAttempt())).toContain('"attempts":[[1764500000,1234,1]]');
  });
  it("round-trips the compact format", () => {
    const back = parseImport(serialize(withAttempt())) as AppState;
    expect(back.cards["gtr6-std:pos2name:0:0"].attempts).toEqual([{ ts: 1764500000000, ms: 1234, correct: true }]);
    expect(back.version).toBe(2);
  });
  it("migrates v1 object attempts", () => {
    const v1 = { version: 1, settings: {}, unlocked: {}, cards: { x: { attempts: [{ ts: 5000, ms: 900, correct: false }], total: 1, wrong: 1, firstSeen: 5000 } } };
    const m = mem({ "notelearner.v1": JSON.stringify(v1) });
    const st = loadState(m, 0);
    expect(st.version).toBe(2);
    expect(st.cards.x.attempts).toEqual([{ ts: 5000, ms: 900, correct: false }]);
  });
  it("defaults autoNext to false and reports small usage", () => {
    expect(defaultState().settings.autoNextBy.keyboard.on).toBe(false);
    expect(storageUsage(defaultState())).toBeLessThan(0.01);
  });
});

describe("locale settings", () => {
  afterEach(() => vi.unstubAllGlobals());
  const browser = (languages: string[]) => vi.stubGlobal("navigator", { languages, language: languages[0] });

  it("preferredLang: the first supported language of the browser's list, else English", () => {
    expect(preferredLang(["de-AT", "en"])).toBe("de");
    expect(preferredLang(["en-GB", "de"])).toBe("en");
    expect(preferredLang(["fr-FR", "de-CH", "en"])).toBe("de");
    expect(preferredLang(["fr", "es"])).toBe("en");
    expect(preferredLang(["DE"])).toBe("de");
    expect(preferredLang([])).toBe("en");
  });
  it("a new state takes the browser language, English note names", () => {
    browser(["de-DE", "en"]);
    expect(defaultState().settings).toMatchObject({ lang: "de", naming: "en" });
    browser(["fr-FR"]);
    expect(defaultState().settings.lang).toBe("en");
  });
  it("without a navigator the default is English", () => {
    vi.stubGlobal("navigator", undefined);
    expect(defaultState().settings.lang).toBe("en");
  });
  it("keeps valid values and replaces invalid ones; a saved language beats the browser", () => {
    browser(["de-DE"]);
    const ok = parseImport(JSON.stringify({ version: 2, settings: { lang: "en", naming: "solfege" }, unlocked: {}, cards: {} })) as AppState;
    expect(ok.settings).toMatchObject({ lang: "en", naming: "solfege" });
    const bad = parseImport(JSON.stringify({ version: 2, settings: { lang: "fr", naming: "x" }, unlocked: {}, cards: {} })) as AppState;
    expect(bad.settings).toMatchObject({ lang: "de", naming: "en" });
  });
});

describe("practice log storage", () => {
  it("defaults: empty log, auto tracking on, bar expanded", () => {
    const st = defaultState();
    expect(st.practice.log).toEqual([]);
    expect(st.settings.tracker).toEqual({ auto: true, collapsed: false });
  });
  it("stores the log compactly and round-trips it", () => {
    const st = defaultState();
    st.practice.log.push({ start: 1764500000000, end: 1764500060000, tool: "drill" });
    st.practice.stopwatch = { acc: 5000, since: null };
    const text = serialize(st);
    expect(text).toContain('"log":[[1764500000,1764500060,1]]');
    const back = parseImport(text) as AppState;
    expect(back.practice.log).toEqual([{ start: 1764500000000, end: 1764500060000, tool: "drill" }]);
    expect(back.practice.stopwatch).toEqual({ acc: 5000, since: null });
  });
  it("older states without practice get an empty one; junk entries are dropped", () => {
    const old = parseImport(JSON.stringify({ version: 2, settings: {}, unlocked: {}, cards: {} })) as AppState;
    expect(old.practice.log).toEqual([]);
    const junk = parseImport(JSON.stringify({ version: 2, settings: {}, unlocked: {}, cards: {}, practice: { log: [[1, 2, 9], "x", [5, 3, 0], [1, 2, 0]] } })) as AppState;
    expect(junk.practice.log).toEqual([{ start: 1000, end: 2000, tool: "karten" }]);
  });
});

describe("storage edge cases", () => {
  it("a corrupt state still loads when the backup cannot be written", () => {
    const full = mem({ "notelearner.v1": "{kaputt" });
    full.setItem = () => { throw new Error("QuotaExceededError"); };
    expect(loadState(full, 1)).toEqual(defaultState());
  });
  it("usage counts all NoteLearner keys, including backups", () => {
    const m = mem({ "notelearner.v1.corrupt-1": "x".repeat(1_000_000), other: "y".repeat(1_000_000) });
    expect(storageUsage(defaultState(), m)).toBeGreaterThan(0.2);
    expect(storageUsage(defaultState(), m)).toBeLessThan(0.21);
  });
});

describe("last export", () => {
  it("defaults to null and survives a round trip", () => {
    expect(defaultState().lastExport).toBeNull();
    const st = defaultState();
    st.lastExport = 1_764_500_000_000;
    expect((parseImport(serialize(st)) as AppState).lastExport).toBe(1_764_500_000_000);
  });
});

describe("card types", () => {
  it("default: both directions, no zones", () => {
    expect(defaultState().settings.cardTypes).toEqual(["pos2name", "name2pos"]);
  });
  it("takes over the old directions setting", () => {
    const one = parseImport(JSON.stringify({ version: 2, settings: { directions: "name2pos" }, unlocked: {}, cards: {} })) as AppState;
    expect(one.settings.cardTypes).toEqual(["name2pos"]);
    const both = parseImport(JSON.stringify({ version: 2, settings: { directions: "both" }, unlocked: {}, cards: {} })) as AppState;
    expect(both.settings.cardTypes).toEqual(["pos2name", "name2pos"]);
  });
  it("keeps valid selections and never ends up empty", () => {
    const z = parseImport(JSON.stringify({ version: 2, settings: { cardTypes: ["zone", "zone", "x"] }, unlocked: {}, cards: {} })) as AppState;
    expect(z.settings.cardTypes).toEqual(["zone"]);
    const none = parseImport(JSON.stringify({ version: 2, settings: { cardTypes: [] }, unlocked: {}, cards: {} })) as AppState;
    expect(none.settings.cardTypes).toEqual(["pos2name", "name2pos"]);
  });
});

describe("text2name in settings", () => {
  it("text2name is a valid card type in saved and imported settings", () => {
    const s = parseImport(JSON.stringify({ version: 2, settings: { cardTypes: ["text2name", "zone"] }, unlocked: {}, cards: {} })) as AppState;
    expect(s.settings.cardTypes).toEqual(["text2name", "zone"]);
    expect(defaultState().settings.cardTypes).toEqual(["pos2name", "name2pos"]);
  });
});

describe("sound setting", () => {
  it("sound setting defaults on and survives normalisation", () => {
    expect(defaultState().settings.sound).toBe(true);
    const off = parseImport(JSON.stringify({ version: 2, settings: { sound: false }, unlocked: {}, cards: {} })) as AppState;
    expect(off.settings.sound).toBe(false);
    const bad = parseImport(JSON.stringify({ version: 2, settings: { sound: "x" }, unlocked: {}, cards: {} })) as AppState;
    expect(bad.settings.sound).toBe(true);
    const missing = parseImport(JSON.stringify({ version: 2, settings: {}, unlocked: {}, cards: {} })) as AppState;
    expect(missing.settings.sound).toBe(true);
  });
});

describe("allnote in settings", () => {
  it("allnote is a valid card type in imports", () => {
    const s = parseImport(JSON.stringify({ version: 2, settings: { cardTypes: ["allnote", "zone"] }, unlocked: {}, cards: {} })) as AppState;
    expect(s.settings.cardTypes).toEqual(["zone", "allnote"]);
  });
});
