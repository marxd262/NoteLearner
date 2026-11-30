import mono from "../../logo/notelearner-mark-mono.svg?raw";
import type { Theme } from "./theme";

/** The pearl blue of the design: light and dark shade (see --accent in styles.css). */
const ACCENT = { light: "#2a6db3", dark: "#7cb6f2" };
const svg = mono.trim();

/** The NoteLearner mark (logo/notelearner-mark-mono.svg) in the current text colour. */
export function logoMark(size: number): string {
  return svg.replace('width="512" height="512"', `width="${size}" height="${size}" class="logo-mark" aria-hidden="true" focusable="false"`);
}

/** The favicon in pearl blue: by the system's scheme for "system", fixed for a chosen design. */
export function faviconHref(theme: Theme): string {
  const icon =
    theme === "system"
      ? svg.replace('fill="currentColor"', 'class="m"').replace("<defs>", `<style>.m{fill:${ACCENT.light}}@media (prefers-color-scheme: dark){.m{fill:${ACCENT.dark}}}</style><defs>`)
      : svg.replace('fill="currentColor"', `fill="${ACCENT[theme]}"`);
  return `data:image/svg+xml,${encodeURIComponent(icon.replace(" width=\"512\" height=\"512\"", ""))}`; // no fixed size: the icon scales to the tab
}
