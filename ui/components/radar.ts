import { daysBetween, dueGaps, openGaps, state } from "../app/state.js";
import { esc } from "./html.js";

const hash = (s: unknown) => [...String(s ?? "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Open gaps as blips: the closer to the centre, the sooner the review.
export function radar(): string {
  const isDue = (g: any) => !g.reviewDue || g.reviewDue <= state.today;
  const blips = [...openGaps()].sort((a: any, b: any) => Number(isDue(b)) - Number(isDue(a))).slice(0, 14).map((g: any) => { // due ones first, so none is cut off
    const due = !g.reviewDue || g.reviewDue <= state.today;
    const days = due ? 0 : Math.max(1, daysBetween(state.today, g.reviewDue));
    const r = due ? 7 + (hash(g.id) % 7) : Math.min(27, 15 + days / 3);
    const a = ((hash(g.id) % 360) * Math.PI) / 180;
    return `<circle class="blip ${due ? "due" : ""}" data-blip="${esc(g.id)}" cx="${(r * Math.cos(a)).toFixed(1)}" cy="${(r * Math.sin(a)).toFixed(1)}" r="${due ? 2.4 : 1.8}"><title>${esc(g.topic)}${due ? " (due now)" : ""}</title></circle>`;
  }).join("");
  return `<svg class="radar" viewBox="-32 -32 64 64" role="img" aria-label="Knowledge gaps: ${openGaps().length} open, ${dueGaps().length} due">
    <circle class="ring" r="30"/><circle class="ring" r="20"/><circle class="ring" r="10"/><path class="sweep" d="M0 0 L0 -30 A30 30 0 0 1 21.2 -21.2 Z"/>${blips}</svg>`;
}
