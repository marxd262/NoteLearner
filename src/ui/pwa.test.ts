// @vitest-environment happy-dom
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { registerPwa, shouldRegister } from "./pwa";

/** Width and height from a PNG's IHDR chunk; throws on anything that is not a PNG. */
function pngSize(path: string): [number, number] {
  const b = readFileSync(path);
  expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(b.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe("app icons", () => {
  it("icons exist in the sizes browsers need", () => {
    expect(pngSize("public/icons/icon-192.png")).toEqual([192, 192]);
    expect(pngSize("public/icons/icon-512.png")).toEqual([512, 512]);
    expect(pngSize("public/icons/icon-maskable-512.png")).toEqual([512, 512]);
  });
});

describe("manifest", () => {
  it("names the app and its icons", () => {
    const m = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
    expect(m).toMatchObject({ name: "NoteLearner", short_name: "NoteLearner", start_url: "./", scope: "./", display: "standalone", background_color: "#141415", theme_color: "#141415" });
    expect(m.icons.map((i: { src: string }) => i.src)).toEqual(["icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"]);
    expect(m.icons[2].purpose).toBe("maskable");
    for (const i of m.icons) expect(existsSync(`public/${i.src}`)).toBe(true);
  });
});

describe("registration", () => {
  const loc = (href: string) => {
    const u = new URL(href);
    return { protocol: u.protocol, hostname: u.hostname };
  };
  it("registers only on https or localhost", () => {
    expect(shouldRegister(loc("https://x.github.io/NoteLearner/"), false)).toBe(true);
    expect(shouldRegister(loc("http://localhost:4173/"), false)).toBe(true);
    expect(shouldRegister(loc("http://127.0.0.1:4173/"), false)).toBe(true);
    expect(shouldRegister(loc("http://example.com/"), false)).toBe(false);
  });
  it("never registers on file: or in dev", () => {
    expect(shouldRegister(loc("file:///C:/dist/index.html"), false)).toBe(false);
    expect(shouldRegister(loc("https://x.github.io/NoteLearner/"), true)).toBe(false);
    const register = vi.fn(async () => ({}));
    const doc = document.implementation.createHTMLDocument("t");
    registerPwa({ serviceWorker: { register } } as never, loc("file:///C:/dist/index.html"), doc, false);
    expect(register).not.toHaveBeenCalled();
    expect(doc.head.querySelector('link[rel="manifest"]')).toBeNull();
  });
  it("on https: registers the worker once and links the manifest once", () => {
    const register = vi.fn(async () => ({}));
    const doc = document.implementation.createHTMLDocument("t");
    const nav = { serviceWorker: { register } } as never;
    registerPwa(nav, loc("https://x.github.io/NoteLearner/"), doc, false);
    registerPwa(nav, loc("https://x.github.io/NoteLearner/"), doc, false);
    expect(register).toHaveBeenCalledWith("./sw.js", { scope: "./" });
    expect(doc.head.querySelectorAll('link[rel="manifest"]')).toHaveLength(1);
    expect(doc.head.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.getAttribute("href")).toBe("./manifest.webmanifest");
  });
  it("a failed registration stays silent", async () => {
    const register = vi.fn(async () => Promise.reject(new Error("blocked")));
    const doc = document.implementation.createHTMLDocument("t");
    expect(() => registerPwa({ serviceWorker: { register } } as never, loc("https://x.github.io/"), doc, false)).not.toThrow();
    await Promise.resolve();
  });
  it("a browser without service workers is fine", () => {
    const doc = document.implementation.createHTMLDocument("t");
    expect(() => registerPwa({} as never, loc("https://x.github.io/"), doc, false)).not.toThrow();
  });
});

// ---------- the service worker, run against an in-memory cache and network ----------
const SCOPE = "https://x.github.io/NoteLearner/";
type Res = { ok: boolean; body: string; clone(): Res };
const res = (body: string, ok = true): Res => ({ ok, body, clone: () => res(body, ok) });
type Req = { method: string; url: string; mode: string };
const req = (path: string, o: Partial<Req> = {}): Req => ({ method: "GET", url: new URL(path, SCOPE).href, mode: path.endsWith("/") ? "navigate" : "no-cors", ...o });

function runWorker(net: (r: Req) => Promise<Res>) {
  const stores = new Map<string, Map<string, Res>>();
  const key = (r: Req | string) => (typeof r === "string" ? new URL(r, SCOPE).href : r.url);
  const cacheOf = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return {
      put: async (r: Req | string, v: Res) => void m.set(key(r), v),
      match: async (r: Req | string) => m.get(key(r)),
      addAll: async (urls: string[]) => urls.forEach((u) => m.set(key(u), res(`precached ${u}`))),
    };
  };
  const caches = {
    open: async (name: string) => cacheOf(name),
    match: async (r: Req | string) => {
      for (const m of stores.values()) if (m.has(key(r))) return m.get(key(r));
      return undefined;
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = {
    registration: { scope: SCOPE },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
    addEventListener: (type: string, h: (e: unknown) => void) => (handlers[type] = h),
  };
  new Function("self", "caches", "fetch", readFileSync("public/sw.js", "utf8"))(self, caches, (r: Req) => net(r));
  const extended = async (type: string, extra: object = {}) => {
    const waits: Promise<unknown>[] = [];
    handlers[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p), ...extra });
    await Promise.all(waits);
  };
  /** Dispatches a fetch; resolves to the response given to respondWith, or "untouched". */
  const fetchEvent = async (r: Req): Promise<Res | "untouched"> => {
    let answer: Promise<Res> | undefined;
    const waits: Promise<unknown>[] = [];
    handlers.fetch({ request: r, respondWith: (p: Promise<Res>) => (answer = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
    if (!answer) return "untouched";
    const out = await answer;
    await Promise.all(waits);
    return out;
  };
  return { stores, self, install: () => extended("install"), activate: () => extended("activate"), fetchEvent };
}

describe("service worker", () => {
  it("precaches the page, manifest and icons on install and takes over at once", async () => {
    const w = runWorker(async () => res("net"));
    await w.install();
    const cached = [...w.stores.get("notelearner-v1")!.keys()];
    for (const p of ["", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"]) expect(cached).toContain(SCOPE + p);
    expect(w.self.skipWaiting).toHaveBeenCalled();
  });

  it("serves the network version and refreshes the cache", async () => {
    const w = runWorker(async () => res("new version"));
    await w.install();
    const out = await w.fetchEvent(req("./"));
    expect(out).toMatchObject({ body: "new version" });
    expect(w.stores.get("notelearner-v1")!.get(SCOPE)!.body).toBe("new version");
  });

  it("offline it serves the cached version; an uncached page falls back to the app", async () => {
    let online = true;
    const w = runWorker(async () => (online ? res("v2") : Promise.reject(new TypeError("offline"))));
    await w.install();
    await w.fetchEvent(req("./"));
    online = false;
    expect(await w.fetchEvent(req("./"))).toMatchObject({ body: "v2" });
    expect(await w.fetchEvent(req("./?from=homescreen", { mode: "navigate" }))).toMatchObject({ body: "v2" });
  });

  it("a failed answer from the server is passed on, not cached", async () => {
    const w = runWorker(async () => res("server error", false));
    await w.install();
    expect(await w.fetchEvent(req("./"))).toMatchObject({ ok: false });
    expect(w.stores.get("notelearner-v1")!.get(SCOPE)!.body).toBe("precached ./");
  });

  it("leaves non-GET and foreign requests alone", async () => {
    const w = runWorker(async () => res("net"));
    expect(await w.fetchEvent(req("./", { method: "POST" }))).toBe("untouched");
    expect(await w.fetchEvent({ method: "GET", url: "https://other.example/x.js", mode: "no-cors" })).toBe("untouched");
  });

  it("activate removes old notelearner caches only, then claims the pages", async () => {
    const w = runWorker(async () => res("net"));
    w.stores.set("notelearner-v0", new Map());
    w.stores.set("other-app", new Map());
    await w.install();
    await w.activate();
    expect([...w.stores.keys()].sort()).toEqual(["notelearner-v1", "other-app"]);
    expect(w.self.clients.claim).toHaveBeenCalled();
  });
});
