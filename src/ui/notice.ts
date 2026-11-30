const SHOW_MS = 4000;
let timer: ReturnType<typeof setTimeout> | undefined;

/** A short, polite status line at the top of the page (e.g. "taken over from another tab"). */
export function showNotice(text: string): void {
  let el = document.querySelector<HTMLElement>("[data-notice]");
  if (!el) {
    el = document.createElement("div");
    el.className = "notice";
    el.setAttribute("data-notice", "");
    el.setAttribute("role", "status");
    document.body.prepend(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (el!.hidden = true), SHOW_MS);
}
