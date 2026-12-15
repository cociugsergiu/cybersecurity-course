// The skill map: every topic taught so far, colored by how solid it is, and what each phase still has to teach.
import { get } from "../app/api.js";
import type { Screen } from "../app/screen.js";
import { desc, esc } from "../components/html.js";
import { pageHead } from "../components/page-head.js";

/** Five steps from shaky to solid; null is "not practised yet". */
const level = (s: number | null) => (s == null ? "none" : String(Math.min(4, Math.floor(s * 5))));
const WORD = ["Shaky", "Weak", "Getting there", "Good", "Solid"];

export async function viewSkills(): Promise<Screen> {
  const d = await get("skills");
  const head = pageHead([["skills"]], "Skill map", desc("How solid each topic is, from your own answers, gaps and reviews. Topics fade a little when they rest for long."));
  if (!d) return `${head}<p class="muted">The skill map is not available.</p>`;
  const legend = `<p class="skilllegend muted">${WORD.map((w, i) => `<span class="sk" data-level="${i}">${w}</span>`).join("")}<span class="sk" data-level="none">Not practised</span></p>`;
  const phases = d.phases.filter((p: any) => p.topics.length).map((p: any) => `<section class="card skillphase"><h2>Phase ${esc(p.n)}: ${esc(p.name)}</h2>
    <div class="skillgrid">${p.topics.map((t: any) => {
      const where = t.lessons[0];
      const facts = t.planned ? "Coming up in this phase" : `${t.strength == null ? "Not answered yet" : `${WORD[Number(level(t.strength))]} · ${Math.round(t.strength * 100)}%`} · ${t.answered} of ${t.exercises} answered${t.openGaps ? ` · ${t.openGaps} open gap${t.openGaps === 1 ? "" : "s"}` : ""}`;
      const inner = `<b>${esc(t.topic)}</b><span class="meter"><span data-w="${Math.round((t.strength ?? 0) * 100)}"></span></span><small>${esc(facts)}</small>`;
      return where ? `<a class="sk tile" data-level="${level(t.strength)}" href="#lesson/${esc(where.session)}" title="${esc(where.title)}">${inner}</a>` : `<div class="sk tile" data-level="${level(t.strength)}">${inner}</div>`;
    }).join("")}</div></section>`).join("");
  return `${head}${legend}${phases || `<div class="card"><p class="muted">Nothing to map yet.</p></div>`}`;
}
