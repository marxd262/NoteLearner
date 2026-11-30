// NoteLearner service worker: network first, so an online visit always gets the newest version;
// offline the last loaded version comes from the cache. Progress lives in IndexedDB and is never touched here.
const CACHE = "notelearner-v1";
const FILES = ["./", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png"];

self.addEventListener("install", (e) => {
  self.skipWaiting(); // a new worker takes over at once: there is no old version to keep alive
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("notelearner-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope)) return; // only our own files
  e.respondWith(
    fetch(req)
      .then(async (res) => {
        if (res.ok) {
          try {
            await (await caches.open(CACHE)).put(req, res.clone());
          } catch {
            // storage full: serve it anyway, offline gets the older copy
          }
        }
        return res;
      })
      .catch(async () => (await caches.match(req)) ?? (req.mode === "navigate" ? await caches.match("./") : undefined) ?? Response.error()),
  );
});
