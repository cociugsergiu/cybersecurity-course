/** What a view gives back: its HTML, and optionally what to do once that is on the page. */
export type Screen = string | { html: string; mounted?: () => void };

// Small pure helpers for what surrounds a screen. No DOM here, so they can be tested on their own.

export const APP_NAME = "Course Studio";

/** The window title: the page, the part of the app it sits in (left out when it says the same), and the app. */
export function windowTitle(page: string, section = ""): string {
  const p = page.replace(/\s+/g, " ").trim(), s = section.replace(/\s+/g, " ").trim();
  return [p, s && s.toLowerCase() !== p.toLowerCase() ? s : "", APP_NAME].filter(Boolean).join(" · ");
}

/** A field's value, as kept in a draft or a snapshot: text for text fields and selects, true/false for a box or radio. */
export type FieldValue = string | boolean;

/** Whether a field differs from what the page drew. For a select, def is the index of the option drawn as chosen
 *  (or -1 when none was marked, which means the first). */
export function differs(f: { kind: "text" | "check" | "select"; value: FieldValue | number; def: FieldValue | number }): boolean {
  if (f.kind === "select") return Number(f.value) !== Math.max(0, Number(f.def));
  return f.value !== f.def;
}

/** Keeps the newest drafts only, so old ones (a gap closed long ago) do not pile up. at: when each was last saved. */
export function trimDrafts<T extends { at: number }>(all: Record<string, T>, max = 30): Record<string, T> {
  const keep = Object.entries(all).filter(([, d]) => d && typeof d.at === "number").sort((a, b) => b[1].at - a[1].at).slice(0, max);
  return Object.fromEntries(keep);
}

/** How to stay on a page after a move away from it was cancelled, given the history entry moved to (null: a new one,
 *  made by a link) and the one shown. "back" steps off the new entry; a number goes that many entries (Back pressed,
 *  so forward again, or the reverse); "replace" means the address changed in place and only needs putting back. */
export function undoMove(to: number | null, shown: number): "back" | "replace" | number {
  if (to === null) return "back";
  return to === shown ? "replace" : shown - to;
}
