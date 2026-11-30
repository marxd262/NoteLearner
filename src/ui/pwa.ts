/**
 * Offline use and install for the hosted version: a service worker (public/sw.js, network first) and the
 * web app manifest. Never on file:// (browsers allow no service worker there) and never in the dev server.
 */
export function shouldRegister(loc: { protocol: string; hostname: string }, dev: boolean): boolean {
  if (dev) return false;
  return loc.protocol === "https:" || (loc.protocol === "http:" && ["localhost", "127.0.0.1"].includes(loc.hostname));
}

export function registerPwa(
  nav: { serviceWorker?: Pick<ServiceWorkerContainer, "register"> } = navigator,
  loc: { protocol: string; hostname: string } = location,
  doc: Document = document,
  dev: boolean = import.meta.env.DEV,
): void {
  if (!shouldRegister(loc, dev)) return;
  // linked here, not in index.html: on file:// the manifest request would only log an error
  if (!doc.head.querySelector('link[rel="manifest"]')) {
    const link = doc.createElement("link");
    link.rel = "manifest";
    link.href = "./manifest.webmanifest";
    doc.head.append(link);
  }
  nav.serviceWorker?.register("./sw.js", { scope: "./" }).catch(() => {}); // the app works without it
}
