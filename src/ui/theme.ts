import { faviconHref } from "./logo";

export type Theme = "system" | "light" | "dark";

/** "system" follows prefers-color-scheme; light/dark pin the design via data-theme on <html>. */
export function applyTheme(theme: Theme): void {
  setFavicon(theme);
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
}

/** The tab icon follows the chosen design (or the system for "system"). */
function setFavicon(theme: Theme): void {
  if (typeof document === "undefined") return;
  let link = document.head.querySelector<HTMLLinkElement>(`link[rel="icon"]`);
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/svg+xml";
    document.head.append(link);
  }
  link.href = faviconHref(theme);
}
