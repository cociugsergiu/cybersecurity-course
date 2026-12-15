// The smallest pieces every screen is made of.
// Rule for all page code: every piece of data goes through esc() before it becomes HTML, and no inline styles are used
// (the Content-Security-Policy forbids them).

export function esc(v: unknown): string {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// key: gives the pill a ticker identity, so it rolls when its text has changed since it was last on screen.
export const pill = (status: string, text: string, key = "") => `<span class="pill ${esc(status)}"${key ? ` data-ticker="${esc(key)}"` : ""}>${esc(text)}</span>`;
export const statusText: Record<string, string> = { done: "Done", current: "In progress", pending: "Not started" };

export function list(items: string[]): string {
  return `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
}

/** A part of the path line at the top of a page, in words: "phase-2" reads "Phase 2", "session-4" "Session 4",
 *  "lessons" "Lessons". Text that is already in words is left as it is. */
export function crumbLabel(part: string): string {
  const t = part.trim(), n = /^([a-z]+)-(\d+)$/.exec(t);
  if (n) return `${n[1][0].toUpperCase()}${n[1].slice(1)} ${n[2]}`;
  return /^[a-z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t;
}

export const desc = (text: string) => `<p class="muted">${esc(text)}</p>`;

/** Positions and widths come from data attributes because inline styles are blocked. */
export function applyGeometry(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-left]").forEach((e) => (e.style.left = e.dataset.left + "%"));
  root.querySelectorAll<HTMLElement>("[data-flex]").forEach((e) => (e.style.flex = e.dataset.flex + " 1 0"));
  root.querySelectorAll<HTMLElement>("[data-w]").forEach((e) => (e.style.width = e.dataset.w + "%"));
}
