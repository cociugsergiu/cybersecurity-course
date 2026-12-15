import { openGaps, state } from "../app/state.js";
import { desc, esc, pill } from "../components/html.js";
import { pageHead } from "../components/page-head.js";
import { radar } from "../components/radar.js";

export function viewGaps(): string {
  const open = openGaps().sort((a: any, b: any) => String(a.reviewDue).localeCompare(String(b.reviewDue)));
  const closed = state.progress.gaps.filter((g: any) => g.resolved);
  const row = (g: any, resolved: boolean) => `<tr><td><b>${esc(g.topic)}</b> ${g.priority && !resolved ? pill("warn", "Certain, but wrong") : ""}${g.notes ? `<br><span class="muted">${esc(g.notes)}</span>` : ""}${g.streak ? `<br><span class="muted">Right ${esc(g.streak)} of 4 reviews in a row</span>` : ""}</td>
    <td>${esc(g.source || "")}</td><td class="mono">${esc(g.noted || "")}</td>
    <td>${resolved ? `<span class="mono">${esc(g.resolved)}</span>` : (!g.reviewDue || g.reviewDue <= state.today ? pill("warn", "Due now", `gap-due-${g.id}`) : `<span class="mono" data-ticker="gap-due-${esc(g.id)}">${esc(g.reviewDue)}</span>`)}</td>
    <td><button class="quiet" data-gap-toggle="${esc(g.id)}" data-resolved="${resolved ? "0" : "1"}">${resolved ? "Reopen" : "Mark resolved"}</button></td></tr>`;
  return `${pageHead([["gaps"]], "Knowledge gaps", desc("Topics that an exercise or your mentor showed to be shaky. Each comes back as a review card on Today after 3 days, then 7, 21 and 60. Four correct reviews in a row close it."), radar())}
  <div class="card"><h2>Open</h2>${open.length
    ? `<div class="scroll"><table><thead><tr><th>Topic</th><th>Found in</th><th>Noted</th><th>Review due</th><th></th></tr></thead><tbody>${open.map((g: any) => row(g, false)).join("")}</tbody></table></div>`
    : `<p>No open gaps. They are recorded here when you miss an exercise, or you can add one yourself.</p>`}</div>
  <div class="card"><h2>Add a gap yourself</h2>
    <form class="grid" data-form="gapAdd">
      <label class="field wide">Topic<input type="text" name="topic" id="gap-topic" maxlength="200" required></label>
      <label class="field wide">What is unclear<textarea name="notes" id="gap-notes"></textarea></label>
      <div class="wide row"><button type="submit">Add gap</button><span class="error" role="alert"></span></div>
    </form></div>
  ${closed.length ? `<div class="card"><h2>Resolved</h2><div class="scroll"><table><thead><tr><th>Topic</th><th>Found in</th><th>Noted</th><th>Resolved</th><th></th></tr></thead><tbody>${closed.map((g: any) => row(g, true)).join("")}</tbody></table></div></div>` : ""}`;
}
