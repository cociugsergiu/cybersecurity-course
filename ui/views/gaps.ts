import { openGaps, slots, slotTitle, state } from "../app/state.js";
import { desc, esc } from "../components/html.js";
import { pageHead } from "../components/page-head.js";
import { radar } from "../components/radar.js";

// Each gap reads as a short note: its topic, what is unclear (the part to read), then one quiet line of details and
// a single action. The details are the same size and style for every gap, so the eye goes straight to the text.

/** "2026-12-11" as "11 Dec", with the year only when it is not this one. */
function day(d: string | null | undefined): string {
  if (!d) return "";
  const at = new Date(d + "T00:00:00");
  if (Number.isNaN(at.getTime())) return esc(d);
  const sameYear = d.slice(0, 4) === String(state.today).slice(0, 4);
  return esc(at.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }));
}

/** Where the gap came from: a link to its lesson when the source is an exercise of one, otherwise a plain word. */
function source(g: any): string {
  const m = /^p(\d+)s(\d+)-/.exec(String(g.source || ""));
  const slot = m && slots.find((s) => s.id === `p${m[1]}-s${m[2]}`);
  if (slot) return `from <a href="#lesson/${esc(slot.id)}" title="${esc(slotTitle(slot))}">session ${slot.index + 1}</a>`;
  const words: Record<string, string> = { chat: "from the mentor chat", review: "from a review", manual: "added by you", warmup: "from a warm-up" };
  return g.source ? esc(words[g.source] ?? `from ${g.source}`) : "added by you";
}

function gap(g: any, resolved: boolean): string {
  const due = !g.reviewDue || g.reviewDue <= state.today;
  const when = resolved ? `<span class="when">Resolved ${day(g.resolved)}</span>`
    : due ? `<span class="when due" data-ticker="gap-due-${esc(g.id)}">Review due now</span>`
    : `<span class="when" data-ticker="gap-due-${esc(g.id)}">Review ${day(g.reviewDue)}</span>`;
  const meta = [when, source(g), `noted ${day(g.noted)}`, !resolved && g.streak ? `${esc(g.streak)} of 4 reviews right` : ""].filter(Boolean);
  return `<li class="gap${g.priority && !resolved ? " sure" : ""}">
    <div class="gaphead"><h3>${esc(g.topic)}</h3>
      <button type="button" class="quiet" data-gap-toggle="${esc(g.id)}" data-resolved="${resolved ? "0" : "1"}" aria-label="${esc(`${resolved ? "Reopen" : "Resolve"} ${g.topic}`)}">${resolved ? "Reopen" : "Resolve"}</button></div>
    ${g.priority && !resolved ? `<p class="flag">You were certain, and it was wrong</p>` : ""}
    ${g.notes && !resolved ? `<p class="gaptext">${esc(g.notes)}</p>` : ""}
    <p class="gapmeta">${meta.map((m) => (m.startsWith("<span") ? m : `<span>${m}</span>`)).join(`<i aria-hidden="true">·</i>`)}</p></li>`;
}

export function viewGaps(): string {
  const open = openGaps().sort((a: any, b: any) => String(a.reviewDue).localeCompare(String(b.reviewDue)));
  const closed = state.progress.gaps.filter((g: any) => g.resolved);
  return `${pageHead([["gaps"]], "Knowledge gaps", desc("Topics that an exercise or your mentor showed to be shaky. Each comes back as a review card on Today after 3 days, then 7, 21 and 60. Four correct reviews in a row close it."), radar())}
  <div class="card"><h2>Open <span class="count">${open.length}</span></h2>${open.length
    ? `<ol class="gaplist">${open.map((g: any) => gap(g, false)).join("")}</ol>`
    : `<p>No open gaps. They are recorded here when you miss an exercise, or you can add one yourself.</p>`}</div>
  <div class="card"><h2>Add a gap yourself</h2>
    <form class="grid" data-form="gapAdd">
      <label class="field wide">Topic<input type="text" name="topic" id="gap-topic" maxlength="200" required></label>
      <label class="field wide">What is unclear<textarea name="notes" id="gap-notes"></textarea></label>
      <div class="wide row"><button type="submit">Add gap</button><span class="error" role="alert"></span></div>
    </form></div>
  ${closed.length ? `<div class="card"><h2>Resolved <span class="count">${closed.length}</span></h2><ol class="gaplist done">${closed.map((g: any) => gap(g, true)).join("")}</ol></div>` : ""}`;
}
