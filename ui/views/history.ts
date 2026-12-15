import { hoursLogged, isDone, slots, slotTitle, state } from "../app/state.js";
import { desc, esc } from "../components/html.js";
import { pageHead } from "../components/page-head.js";
import { streakTile } from "../components/streak-tile.js";
import { friendlyDate } from "./dates.js";

export function viewHistory(): string {
  const done = slots.filter((s) => isDone(s.id)).map((s) => ({ s, e: state.progress.sessions[s.id] }))
    .sort((a, b) => String(b.e.date).localeCompare(String(a.e.date)) || b.s.index - a.s.index);
  const head = pageHead([["settings", "#settings"], ["history"]], "History", desc("Every session you logged, newest first, with its hours, quiz score and notes. Remove from log takes a session logged by mistake back out, with its notes and quiz score; your exercise answers stay."));
  if (!done.length) return `${head}<div class="card"><p>No sessions logged yet. Complete your first session on the <a href="#progress">Progress</a> screen and it appears here.</p></div>`;
  const quizzes = done.filter((d) => d.e.quiz);
  const avg = quizzes.length ? Math.round((quizzes.reduce((a, d) => a + d.e.quiz.score / d.e.quiz.total, 0) / quizzes.length) * 100) + "%" : "none yet";
  return `${head}
  <div class="tiles">
    <div class="tile"><small>Sessions logged</small><b data-ticker="history-sessions">${done.length}</b></div>
    <div class="tile"><small>Hours</small><b data-ticker="history-hours">${hoursLogged()}</b></div>
    <div class="tile"><small>Average quiz score</small><b data-ticker="history-quiz">${avg}</b></div>
    ${streakTile()}
    <div class="tile"><small>Started</small><b>${esc(friendlyDate(state.progress.startDate, state.today))}</b></div>
  </div>
  <div class="card scroll"><table><thead><tr><th>Date</th><th>#</th><th>Session</th><th class="num">Hours</th><th class="num">Quiz</th><th>Notes</th><th><span class="sr">Remove</span></th></tr></thead><tbody>
  ${done.map(({ s, e }) => `<tr><td><time datetime="${esc(e.date)}">${esc(friendlyDate(e.date, state.today))}</time></td><td class="mono">${s.index + 1}</td>
    <td>${esc(slotTitle(s))}<br><span class="muted">Phase ${s.phase.n}: ${esc(s.phase.name)}</span></td>
    <td class="num">${esc(e.hours)}</td><td class="num">${e.quiz ? `${esc(e.quiz.score)}/${esc(e.quiz.total)}` : ""}</td><td>${esc(e.notes || "")}</td>
    <td><button type="button" class="quiet" data-reopen="${esc(s.id)}" aria-label="${esc(`Remove session ${s.index + 1} from the log: ${slotTitle(s)}`)}">Remove from log</button></td></tr>`).join("")}
  </tbody></table></div>`;
}
