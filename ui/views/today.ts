import { view } from "../app/view.js";
import { stored, store } from "../app/browser-store.js";
import { currentCategory, doneCount, dueGaps, forecast, nextSlot, openGaps, pace, realPace, slots, slotTitle, state } from "../app/state.js";
import { esc } from "../components/html.js";
import { countUp, scramble, typeOut } from "../components/motion.js";
import { pageHead } from "../components/page-head.js";
import { radar } from "../components/radar.js";
import { rankLine } from "../components/rank.js";
import { reviewCards } from "../components/review.js";
import { mountWriter, writerSlot } from "../components/session-writer.js";
import { mountWarmupCard, warmupSlot } from "./warmup.js";
import { streakTile } from "../components/streak-tile.js";
import { kindName } from "../app/labels.js";
import { background } from "../effects/page-background.js";
import { fxBurst, fxRipple } from "../effects/stage.js";

export function viewToday(): string {
  const total = slots.length, done = doneCount(), next = nextSlot();
  const rp = realPace();
  const due = dueGaps();
  const tiles = `<div class="tiles">
    <a class="tile sessions" href="#roadmap" aria-label="Sessions: ${done} of ${total} done. Open the roadmap"><canvas class="rain" aria-hidden="true"></canvas><small>Sessions</small><b><span data-countup>${done}</span> <span class="muted">/ ${total}</span></b><div class="meter"><span data-w="${(done / total) * 100}"></span></div></a>
    <div class="tile"><small>Pace, sessions a week</small><b data-ticker="pace">${pace().toFixed(1)}</b><small>${rp ? "measured from your log" : "planned; measured after 3 weeks"}</small></div>
    ${streakTile()}
    <div class="tile"><small>Forecast finish</small><b data-ticker="forecast">${esc(forecast(total).split(" (")[0])}</b><small data-ticker="forecast-in">${esc((forecast(total).split("(")[1] || "").replace(")", ""))}</small></div>
    <a class="tile gaps" href="#gaps"><small>Knowledge gaps</small><b data-ticker="gaps-open">${openGaps().length}</b><small data-ticker="gaps-due">${due.length ? due.length + " due for review" : "none due"}</small>${radar()}</a>
  </div>`;
  const head = pageHead([["progress"]], "Progress", rankLine());
  if (!next) return `${head}${tiles}<div class="card focus"><h2>Course complete</h2><p>Every session is logged. Congratulations.</p></div>`;

  const checks: boolean[] = state.progress.tasks[next.id] || [];
  const tasks = next.plan?.tasks?.length
    ? `<ul class="tasks">${next.plan.tasks.map((t: string, i: number) =>
        `<li><label><input type="checkbox" data-task="${i}" data-session="${esc(next.id)}" ${checks[i] ? "checked" : ""}><span>${esc(t)}</span></label></li>`).join("")}</ul>`
    : "";
  const lesson = next.plan?.lesson
    ? `<p><a href="#lesson/${esc(next.id)}">Open the lesson</a></p>`
    : writerSlot();

  return `${head}${tiles}${autoCompletedCards()}${reviewCards()}${state.app?.features?.warmup === false ? "" : warmupSlot()}
  <div class="card focus">
    <p class="label">Next session · ${next.index + 1} of ${total}</p>
    <h2 data-typed>${esc(slotTitle(next))}</h2>
    <div class="row"><span class="kind">${esc(kindName(next.plan?.kind) || "Session")}</span><span class="muted">Phase ${next.phase.n}: <span data-phase-name>${esc(next.phase.name)}</span> · session ${next.k} of ${next.phase.sessions}</span></div>
    ${lesson}${tasks}
  </div>
  <details class="card">
    <summary>Log this session yourself</summary>
    <p class="muted">You rarely need this. Sessions are logged for you when their exercises are finished or your work is accepted. Use this form when you studied away from this app. Any block of time counts; enter the hours you really spent.</p>
    <form class="grid" data-form="session" data-session="${esc(next.id)}">
      <label class="field">Date<input type="date" name="date" id="log-date" value="${esc(state.today)}" required></label>
      <label class="field">Hours<input type="number" name="hours" id="log-hours" value="${state.course.sessionHours}" min="0.25" max="24" step="0.25" required></label>
      <label class="field">Quiz score<input type="number" name="quizScore" id="log-score" min="0" step="1" placeholder="optional"></label>
      <label class="field">Quiz out of<input type="number" name="quizTotal" id="log-total" min="1" step="1" placeholder="optional"></label>
      <label class="field wide">Notes<textarea name="notes" id="log-notes" placeholder="What was covered, what was hard"></textarea></label>
      <div class="wide row"><button type="submit">Mark session complete</button><span class="error" role="alert"></span></div>
    </form>
  </details>
  ${due.length > 3 ? `<p><a href="#gaps">All ${due.length} gaps due for review</a></p>` : ""}`;
}

function autoCompletedCards(): string {
  return slots.filter((s) => state.progress.sessions[s.id]?.auto).map((s) => `<div class="card">
    <h2>Session ${s.index + 1} is complete</h2>
    <p>You finished “${esc(slotTitle(s))}”, so the session was logged for you. How long did it really take?</p>
    <form data-form="hours" data-session="${esc(s.id)}" class="row">
      <label class="field">Hours<input type="number" name="hours" value="${esc(state.progress.sessions[s.id].hours)}" min="0.25" max="24" step="0.25" required class="short"></label>
      <button type="submit">Save hours</button><span class="error" role="alert"></span>
    </form></div>`).join("");
}

let typedFor = "";

// A welcome when the app is opened or refreshed on this page: three pulses spread through the background letters,
// a moment apart. Only once per page load, not when coming back from another page. fxRipple skips it when the
// system asks for reduced motion.
let welcomed = false;
function welcome() {
  if (welcomed) return;
  welcomed = true;
  if (performance.now() > 6000) return; // the app was opened on another page and the learner came here later
  const x = innerWidth / 2, y = Math.min(innerHeight * 0.42, 420);
  [250, 900, 1550].forEach((ms) => setTimeout(() => fxRipple(x, y, 140), ms));
}

// Runs after the Today screen is on the page: starts the background and animates whatever changed since last time.
export function todayEffects() {
  const next = nextSlot(), done = doneCount();
  view.dataset.cat = String(currentCategory());
  background();
  welcome();
  mountWriter();
  mountWarmupCard();
  const last = stored("seen", { done: -1, phase: -1 });
  const seen = last.done >= 0 ? last : null; // null on a first visit
  const now = { done, phase: next ? next.phase.n : -1 };
  const title = view.querySelector<HTMLElement>("[data-typed]");
  if (title && next && typedFor !== next.id) { typedFor = next.id; typeOut(title); }
  if (seen) {
    const counter = view.querySelector<HTMLElement>("[data-countup]");
    if (counter && done > seen.done) { countUp(counter, seen.done, done); fxBurst(); view.querySelector(".tile.sessions")?.classList.add("leveled"); }
    const phase = view.querySelector<HTMLElement>("[data-phase-name]");
    if (phase && now.phase !== seen.phase && now.phase >= 0) { scramble(phase); phase.closest(".card")?.classList.add("unlocked"); }
  }
  store("seen", now);
}
