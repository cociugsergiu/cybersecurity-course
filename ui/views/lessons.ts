import { kindName, workKinds } from "../app/labels.js";
import { portfolioLink } from "../components/portfolio-link.js";
import { isDone, nextSlot, phaseDone, slots, state } from "../app/state.js";
import { desc, esc, pill, statusText } from "../components/html.js";
import { icon } from "../components/icons.js";
import { pageHead } from "../components/page-head.js";

export function viewLessons(): string {
  const next = nextSlot();
  const cards = state.course.phases.map((p: any) => {
    const mine = slots.filter((s) => s.phase === p);
    const planned = mine.filter((s) => s.plan);
    const rows = planned.map((s) => {
      const st = isDone(s.id) ? "done" : next && next.id === s.id ? "current" : "pending";
      const title = s.plan.lesson ? `<a href="#lesson/${esc(s.id)}">${esc(s.plan.title)}</a>` : esc(s.plan.title);
      return `<li><span class="n">${s.index + 1}</span><span class="kind">${esc(kindName(s.plan.kind) || "")}</span><span>${title}</span>${pill(st, st === "current" ? "Next" : statusText[st], `slot-${s.id}`)}${s.plan.lesson ? "" : `<span class="muted">lesson not written yet</span>`}</li>`;
    }).join("");
    const rest = mine.length - planned.length;
    return `<div class="card phase" data-cat="${p.cat}">
      <div class="phead"><span class="pnum">Phase ${p.n}</span><h2>${esc(p.name)}</h2><span class="right" data-ticker="lessons-done-${p.n}">${phaseDone(p)} of ${p.sessions} done</span></div>
      ${rows ? `<ul class="slots">${rows}</ul>` : ""}
      ${rest ? `<p class="muted">${rest} ${rows ? "more " : ""}session${rest === 1 ? "" : "s"} outlined when you get there.</p>` : ""}
    </div>`;
  }).join("");
  const ex = state.lessonExercises;
  const exDone = ex.filter((e: any) => e.status === "done" || e.status === "shown").length;
  const tasks = slots.reduce((n, s) => n + (s.plan?.exercises?.length || 0), 0);
  // A heading with the link in it, and the whole card as its target (card.css .cardlink).
  const exCard = `<div class="card excard">${icon("pencil")}
    <span class="stack"><h2><a class="cardlink" href="#exercises">Exercises</a></h2><span class="muted" data-ticker="lessons-exercises">${ex.length ? `${exDone} of ${ex.length} lesson exercises finished` : "No lesson exercises yet"} · ${tasks} ${esc(workKinds())} task${tasks === 1 ? "" : "s"}</span></span>
    <span class="go" aria-hidden="true">Open ${icon("arrow")}</span></div>`;
  return `${pageHead([["lessons"]], "Lessons", desc("Lessons are written one session at a time, so each can build on the last. Read them here: the files on disk contain the answers."), portfolioLink())}<div class="stack">${exCard}${cards}</div>`;
}
