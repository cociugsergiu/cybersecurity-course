import { capital, kindShort, workKinds, kindName } from "../app/labels.js";
import { slots, slotTitle, state } from "../app/state.js";
import { EX_STATUS, TYPE_LABEL } from "../components/exercise.js";
import { desc, esc, pill, statusText } from "../components/html.js";
import { pageHead } from "../components/page-head.js";

export function viewExercises(): string {
  const inLessons = state.lessonExercises.map((e: any) => {
    const slot = slots.find((s) => s.id === e.session);
    const [cls, label] = EX_STATUS[e.status] || EX_STATUS.todo;
    return `<tr><td><a href="#lesson/${esc(e.session)}">${esc(e.title)}</a></td><td>${esc(TYPE_LABEL[e.type] || e.type)}</td>
      <td>${slot ? `Session ${slot.index + 1}: ${esc(slotTitle(slot))}` : ""}</td><td>${pill(cls, label, `exercise-${e.id}`)}</td><td class="num" data-ticker="attempts-${esc(e.id)}">${e.attempts}</td><td class="num" data-ticker="hints-${esc(e.id)}">${e.hints}</td></tr>`;
  });
  const lessonTable = inLessons.length
    ? `<div class="card scroll"><h2>In lessons</h2><table><thead><tr><th>Exercise</th><th>Kind</th><th>Lesson</th><th>Status</th><th class="num">Attempts</th><th class="num">Hints used</th></tr></thead><tbody>${inLessons.join("")}</tbody></table></div>` : "";
  const rows: string[] = [];
  for (const s of slots) for (const ex of s.plan?.exercises || []) {
    const mine = state.progress.exercises[ex.id] || {};
    const st = mine.status === "done" ? "done" : mine.status === "doing" ? "current" : "pending";
    rows.push(`<tr><td>${ex.url ? `<a href="${esc(ex.url)}" target="_blank" rel="noopener noreferrer">${esc(ex.title)}</a>` : esc(ex.title)}</td>
      <td>${esc(kindName(ex.kind) || ex.kind || "")}</td><td>Phase ${s.phase.n}</td><td>${pill(st, st === "current" ? "In progress" : statusText[st])}</td>
      <td class="mono">${esc(mine.solution || "")}</td><td>${esc(mine.grade || "")}</td><td>${esc(mine.feedback || "")}</td></tr>`);
  }
  const body = rows.length
    ? `<div class="card scroll"><h2>${esc(capital(workKinds()))} tasks</h2><table><thead><tr><th>Exercise</th><th>Kind</th><th>Phase</th><th>Status</th><th>Your solution</th><th>Grade</th><th>Feedback</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`
    : `<div class="card"><h2>${esc(capital(workKinds()))} tasks</h2><p>None set yet. Each ${esc(kindShort("build"))} and ${esc(kindShort("break"))} session adds its larger tasks here, with your solution and its grade beside it.</p><p class="muted">The <a href="#roadmap">roadmap</a> lists what every phase will ask of you.</p></div>`;
  return `${pageHead([["lessons", "#lessons"], ["exercises"]], "Exercises", desc(`Every exercise from your lessons, and the larger ${workKinds()} tasks with your solutions and grades.`))}${lessonTable}${body}`;
}
