// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { defaultState } from "../core/store";
import { dataPage } from "./data";
import { homePage } from "./home";

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("data tab", () => {
  it("is the third progress tab and shows storage, safety and backup", async () => {
    const root = document.createElement("div");
    dataPage(root, { state: defaultState(), save: vi.fn(() => true) });
    const tabs = [...root.querySelectorAll<HTMLAnchorElement>("[data-tabs] a")];
    expect(tabs.map((a) => a.getAttribute("href"))).toEqual(["#/fortschritt", "#/fortschritt/zeit", "#/fortschritt/daten", "#/fortschritt/gitarre"]);
    expect(tabs[2].getAttribute("aria-current")).toBe("page");
    expect(root.querySelector("[data-usage]")!.textContent).toMatch(/%/);
    expect(root.querySelector("[data-breakdown]")).not.toBeNull();
    expect(root.querySelector("[data-last-export]")!.textContent).toContain("noch nie");
    await flush();
    expect(root.querySelector("[data-probe-ls]")!.textContent).not.toBe("");
  });
  it("export records the time and saves", () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const state = defaultState();
    const save = vi.fn(() => true);
    const root = document.createElement("div");
    dataPage(root, { state, save });
    root.querySelector<HTMLButtonElement>("[data-export]")!.click();
    expect(state.lastExport).not.toBeNull();
    expect(save).toHaveBeenCalled();
    expect(root.querySelector("[data-last-export]")!.textContent).not.toContain("noch nie");
    vi.restoreAllMocks();
  });
});

describe("home after the move", () => {
  it("has no export/import buttons but reminds of a missing backup once there is data", () => {
    const state = defaultState();
    const root = document.createElement("div");
    homePage(root, { state, save: vi.fn(() => true) });
    expect(root.querySelector("[data-export]")).toBeNull();
    expect(root.querySelector("[data-backup-hint]")).toBeNull(); // nothing to lose yet
    state.cards.x = { attempts: [{ ts: 0, ms: 1, correct: true }], total: 1, wrong: 0, firstSeen: 0 };
    homePage(root, { state, save: vi.fn(() => true) });
    const hint = root.querySelector<HTMLAnchorElement>("[data-backup-hint]")!;
    expect(hint.textContent).toContain("Noch kein Backup");
    expect(hint.getAttribute("href")).toBe("#/fortschritt/daten");
    state.lastExport = Date.now() - 2 * 86_400_000;
    homePage(root, { state, save: vi.fn(() => true) });
    expect(root.querySelector("[data-backup-hint]")).toBeNull();
  });
});

describe("data tab with IndexedDB", () => {
  it("shows the database location, the tables with counts and the schema", async () => {
    const { IDBFactory } = await import("fake-indexeddb");
    const { IdbStore } = await import("../core/db");
    const { ping } = await import("../core/practice");
    const db = await IdbStore.open(new IDBFactory());
    const state = defaultState();
    state.cards.c1 = { attempts: [{ ts: 1_764_500_000_000, ms: 900, correct: true }, { ts: 1_764_600_000_000, ms: 800, correct: true }], total: 2, wrong: 0, firstSeen: 1_764_500_000_000 };
    ping(state.practice, 1_764_550_000_000, "karten");
    await db.save(state);
    const root = document.createElement("div");
    dataPage(root, { state, save: vi.fn(() => true), storage: "indexeddb", db });
    await new Promise((r) => setTimeout(r, 50));
    expect(root.textContent).toContain("IndexedDB");
    const rows = [...root.querySelectorAll("[data-db] tbody tr")].map((r) => [...r.querySelectorAll("td")].map((td) => td.textContent));
    expect(rows[0].slice(0, 3)).toEqual(["attempts", "Kartenversuche", "2"]);
    expect(rows[1].slice(0, 3)).toEqual(["practice", "Übungszeit-Phasen", "1"]);
    expect(rows[2][2]).toBe("5 Schlüssel");
    expect(root.querySelector("[data-db-meta]")!.textContent).toContain("Schema-Version 1");
    expect(root.querySelector("[data-backup-contains]")!.textContent).toContain("2 Versuche");
  });
});
