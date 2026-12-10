// Tracker front end. Plain TypeScript, no framework; the server strips the types before sending it.
// Rule for this file: every piece of data goes through esc() before it becomes HTML,
// and no inline styles are used (the Content-Security-Policy forbids them).

type State = { course: any; progress: any; today: string };
type Slot = { id: string; phase: any; k: number; index: number; plan: any | null };

let state: State;
let slots: Slot[] = [];
const view = document.getElementById("view") as HTMLElement;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const KINDS: Record<string, string> = { understand: "Understand", build: "Build", break: "Break and review" };

function esc(v: unknown): string {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// ---------- data ----------

async function load() {
  const res = await fetch("/api/state");
  if (!res.ok) throw new Error("Could not load the course data");
  state = await res.json();
  slots = [];
  for (const phase of state.course.phases) {
    for (let k = 1; k <= phase.sessions; k++) {
      const id = `${phase.id}-s${k}`;
      slots.push({ id, phase, k, index: slots.length, plan: (phase.plan || []).find((p: any) => p.id === id) || null });
    }
  }
}

async function post(action: string, body: object): Promise<string | null> {
  const res = await fetch("/api/" + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) return data.error || "That did not work";
  state.progress = data.progress;
  return null;
}

const isDone = (id: string) => Boolean(state.progress.sessions[id]);
const doneCount = () => slots.filter((s) => isDone(s.id)).length;
const nextSlot = () => slots.find((s) => !isDone(s.id)) || null;
const hoursLogged = () => Object.values(state.progress.sessions).reduce((a: number, s: any) => a + (s.hours || 0), 0);
const phaseDone = (p: any) => slots.filter((s) => s.phase === p && isDone(s.id)).length;

function phaseStatus(p: any): "done" | "current" | "pending" {
  const d = phaseDone(p);
  if (d >= p.sessions) return "done";
  const next = nextSlot();
  return d > 0 || (next && next.phase === p) ? "current" : "pending";
}

function daysBetween(a: string, b: string): number {
  return (new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000;
}

// Real pace needs some history before it means anything.
function realPace(): number | null {
  const days = daysBetween(state.progress.startDate, state.today);
  const done = doneCount();
  return done >= 6 && days >= 21 ? done / (days / 7) : null;
}
const pace = () => realPace() ?? state.progress.plannedPace;

function forecast(sessionsFromStart: number): string {
  const left = sessionsFromStart - doneCount();
  if (left <= 0) return "reached";
  const weeks = left / pace();
  const d = new Date(new Date(state.today + "T00:00:00").getTime() + weeks * 7 * 86400000);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()} (in about ${Math.round(weeks)} weeks)`;
}

const openGaps = () => state.progress.gaps.filter((g: any) => !g.resolved);
const dueGaps = () => openGaps().filter((g: any) => !g.reviewDue || g.reviewDue <= state.today);

// ---------- small pieces ----------

const pill = (status: string, text: string) => `<span class="pill ${esc(status)}">${esc(text)}</span>`;
const statusText: Record<string, string> = { done: "Done", current: "In progress", pending: "Not started" };

function slotTitle(s: Slot): string {
  return s.plan ? s.plan.title : `Session ${s.k} of ${s.phase.sessions}`;
}

function list(items: string[]): string {
  return `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
}

// Positions and widths come from data attributes because inline styles are blocked.
function applyGeometry() {
  view.querySelectorAll<HTMLElement>("[data-left]").forEach((e) => (e.style.left = e.dataset.left + "%"));
  view.querySelectorAll<HTMLElement>("[data-flex]").forEach((e) => (e.style.flex = e.dataset.flex + " 1 0"));
  view.querySelectorAll<HTMLElement>("[data-w]").forEach((e) => (e.style.width = e.dataset.w + "%"));
}

// ---------- views ----------

function viewToday(): string {
  const total = slots.length, done = doneCount(), next = nextSlot();
  const rp = realPace();
  const due = dueGaps();
  const tiles = `<div class="tiles">
    <div class="tile"><small>Sessions</small><b>${done} <span class="muted">/ ${total}</span></b><div class="meter"><span data-w="${(done / total) * 100}"></span></div></div>
    <div class="tile"><small>Hours logged</small><b>${hoursLogged()}</b><small>of about ${total * state.course.sessionHours}</small></div>
    <div class="tile"><small>Pace, sessions a week</small><b>${pace().toFixed(1)}</b><small>${rp ? "measured from your log" : "planned; measured after 3 weeks"}</small></div>
    <div class="tile"><small>Forecast finish</small><b>${esc(forecast(total).split(" (")[0])}</b><small>${esc((forecast(total).split("(")[1] || "").replace(")", ""))}</small></div>
    <div class="tile"><small>Knowledge gaps</small><b>${openGaps().length}</b><small>${due.length ? due.length + " due for review" : "none due"}</small></div>
  </div>`;
  if (!next) return `<h1>Today</h1>${tiles}<div class="card focus"><h2>Course complete</h2><p>Every session is logged. Congratulations.</p></div>`;

  const checks: boolean[] = state.progress.tasks[next.id] || [];
  const tasks = next.plan?.tasks?.length
    ? `<ul class="tasks">${next.plan.tasks.map((t: string, i: number) =>
        `<li><label><input type="checkbox" data-task="${i}" data-session="${esc(next.id)}" ${checks[i] ? "checked" : ""}><span>${esc(t)}</span></label></li>`).join("")}</ul>`
    : `<p class="muted">This session has no outline yet. Your mentor prepares it when you start the session.</p>`;
  const lesson = next.plan?.lesson
    ? `<p><a href="#lesson/${esc(next.id)}">Open the lesson</a></p>`
    : `<p class="muted">The lesson is written when you start this session with your mentor.</p>`;

  const firstRun = done === 0
    ? `<div class="card"><h2>New here?</h2><p>Start the tracker, open this folder in Claude Code and say <b>start the next session</b>. Your mentor writes the lesson, guides the work and records the result here.</p><p><a href="#guide">See how a session works</a></p></div>`
    : "";
  return `<h1>Today</h1>${firstRun}${tiles}
  <div class="card focus">
    <p class="label">Next session · ${next.index + 1} of ${total}</p>
    <h2>${esc(slotTitle(next))}</h2>
    <div class="row"><span class="kind">${esc(KINDS[next.plan?.kind] || "Session")}</span><span class="muted">Phase ${next.phase.n}: ${esc(next.phase.name)} · session ${next.k} of ${next.phase.sessions}</span></div>
    ${lesson}${tasks}
  </div>
  <details class="card">
    <summary>Log this session yourself</summary>
    <p class="muted">You rarely need this. Your mentor records the session for you when you finish. Use this form only when you studied without a mentor, or to log time your mentor was not part of. Any block of time counts; enter the hours you really spent.</p>
    <form class="grid" data-form="session" data-session="${esc(next.id)}">
      <label class="field">Date<input type="date" name="date" id="log-date" value="${esc(state.today)}" required></label>
      <label class="field">Hours<input type="number" name="hours" id="log-hours" value="${state.course.sessionHours}" min="0.25" max="24" step="0.25" required></label>
      <label class="field">Quiz score<input type="number" name="quizScore" id="log-score" min="0" step="1" placeholder="optional"></label>
      <label class="field">Quiz out of<input type="number" name="quizTotal" id="log-total" min="1" step="1" placeholder="optional"></label>
      <label class="field wide">Notes<textarea name="notes" id="log-notes" placeholder="What was covered, what was hard"></textarea></label>
      <div class="wide row"><button type="submit">Mark session complete</button><span class="error" role="alert"></span></div>
    </form>
  </details>
  ${due.length ? `<div class="card"><h2>Due for review</h2>${list(due.slice(0, 5).map((g: any) => g.topic))}<p><a href="#gaps">All knowledge gaps</a></p></div>` : ""}`;
}

function viewRoadmap(): string {
  const total = slots.length, done = doneCount(), c = state.course;
  const paceOptions = [1, 2, 3, 4, 5, 6, 8].map((v) =>
    `<option value="${v}" ${v === state.progress.plannedPace ? "selected" : ""}>${v} a week (${v * c.sessionHours} h)</option>`).join("");
  let cum = 0;
  const segs = c.phases.map((p: any) => {
    const part = (phaseDone(p) / p.sessions) * 100;
    return `<a class="seg" href="#roadmap" data-jump="phase-${p.n}" data-cat="${esc(p.category)}" data-flex="${p.sessions}" title="Phase ${p.n}: ${esc(p.name)}"><i data-w="${part}"></i><b>${p.n}</b></a>`;
  }).join("");
  const ticks = `<span data-left="0">0</span>` + c.phases.map((p: any) => {
    cum += p.sessions;
    return p.sessions >= 10 || cum === total ? `<span data-left="${(cum / total) * 100}">${cum}</span>` : "";
  }).join("");
  const pins = `<div class="pin here" data-left="${Math.max(2.5, ((done + 0.5) / total) * 100)}"><span>you</span></div>` +
    c.milestones.map((m: any) => `<div class="pin" data-left="${(m.afterSession / total) * 100}"><span>${esc(m.id)}</span></div>`).join("");
  let from = 0;
  const phases = c.phases.map((p: any) => {
    const st = phaseStatus(p), a = from + 1, b = from + p.sessions;
    from = b;
    const passed = state.progress.checkpointsPassed.includes(p.n);
    return `<article class="card phase ${st === "current" ? "current" : ""}" id="phase-${p.n}" data-cat="${esc(p.category)}">
      <div class="phead"><span class="pnum">PHASE ${p.n}</span><h3>${esc(p.name)}</h3>${pill(st, statusText[st] + (passed ? ", checkpoint passed" : ""))}
        <span class="right">sessions ${a} to ${b} · ${phaseDone(p)} of ${p.sessions} done · ${p.sessions * c.sessionHours} h</span></div>
      <p class="muted">${esc(p.why)}</p>
      <div class="cols">
        <div><p class="label">Understand</p>${list(p.understand)}</div>
        <div><p class="label">Build</p>${list(p.build)}</div>
        <div><p class="label">Break</p>${list(p.break)}</div>
        <div><p class="label">Checkpoint</p><p>${esc(p.checkpoint)}</p></div>
      </div>${p.note ? `<p class="note">${esc(p.note)}</p>` : ""}
    </article>`;
  }).join("");
  const rp = realPace();
  return `<h1>Roadmap</h1>
  <div class="card">
    <div class="row"><label for="pace">Planned pace</label><select id="pace" class="auto">${paceOptions}</select>
      <span class="muted">${rp ? `Your real pace is ${rp.toFixed(1)} a week, and the forecast uses it.` : "The forecast switches to your real pace after about three weeks of logged sessions."}</span></div>
    <p>Forecast finish: <b>${esc(forecast(total))}</b></p>
    <div class="scroll"><div class="track"><div class="pins">${pins}</div><div class="bar">${segs}</div><div class="ticks">${ticks}</div></div></div>
    <ul class="key">${Object.entries(c.categories).map(([k, v]) => `<li data-cat="${esc(k)}"><span class="sw"></span>${esc(v)}</li>`).join("")}</ul>
    <ul class="key">${c.milestones.map((m: any) => `<li><span class="pill">${esc(m.id)}</span>Session ${m.afterSession}: ${esc(m.text)}. ${esc(forecast(m.afterSession))}</li>`).join("")}</ul>
  </div>
  <div class="stack">${phases}</div>`;
}

function viewLessons(): string {
  const next = nextSlot();
  const cards = state.course.phases.map((p: any) => {
    const mine = slots.filter((s) => s.phase === p);
    const planned = mine.filter((s) => s.plan);
    const rows = planned.map((s) => {
      const st = isDone(s.id) ? "done" : next && next.id === s.id ? "current" : "pending";
      const title = s.plan.lesson ? `<a href="#lesson/${esc(s.id)}">${esc(s.plan.title)}</a>` : esc(s.plan.title);
      return `<li><span class="n">${s.index + 1}</span><span class="kind">${esc(KINDS[s.plan.kind] || "")}</span><span>${title}</span>${pill(st, st === "current" ? "Next" : statusText[st])}${s.plan.lesson ? "" : `<span class="muted">lesson not written yet</span>`}</li>`;
    }).join("");
    const rest = mine.length - planned.length;
    return `<div class="card phase" data-cat="${esc(p.category)}">
      <div class="phead"><span class="pnum">PHASE ${p.n}</span><h3>${esc(p.name)}</h3><span class="right">${phaseDone(p)} of ${p.sessions} done</span></div>
      ${rows ? `<ul class="slots">${rows}</ul>` : ""}
      ${rest ? `<p class="muted">${rest} ${rows ? "more " : ""}session${rest === 1 ? "" : "s"} outlined when you get there.</p>` : ""}
    </div>`;
  }).join("");
  return `<h1>Lessons</h1><p class="muted">Lessons are written one session ahead, so they fit what you already know.</p><div class="stack">${cards}</div>`;
}

async function viewLesson(id: string): Promise<string> {
  const slot = slots.find((s) => s.id === id);
  if (!slot?.plan?.lesson) return `<h1>Lesson</h1><p>This lesson has not been written yet. <a href="#lessons">Back to lessons</a></p>`;
  const res = await fetch("/api/lesson?path=" + encodeURIComponent(slot.plan.lesson));
  if (!res.ok) return `<h1>Lesson</h1><p class="error">The lesson file could not be read. <a href="#lessons">Back to lessons</a></p>`;
  return `<p><a href="#lessons">All lessons</a> · <span class="muted">Phase ${slot.phase.n}, session ${slot.k}</span></p><div class="prose">${markdown(await res.text())}</div>`;
}

function viewExercises(): string {
  const rows: string[] = [];
  for (const s of slots) for (const ex of s.plan?.exercises || []) {
    const mine = state.progress.exercises[ex.id] || {};
    const st = mine.status === "done" ? "done" : mine.status === "doing" ? "current" : "pending";
    rows.push(`<tr><td>${ex.url ? `<a href="${esc(ex.url)}" target="_blank" rel="noopener noreferrer">${esc(ex.title)}</a>` : esc(ex.title)}</td>
      <td>${esc(KINDS[ex.kind] || ex.kind || "")}</td><td>Phase ${s.phase.n}</td><td>${pill(st, st === "current" ? "In progress" : statusText[st])}</td>
      <td class="mono">${esc(mine.solution || "")}</td><td>${esc(mine.grade || "")}</td><td>${esc(mine.feedback || "")}</td></tr>`);
  }
  const body = rows.length
    ? `<div class="card scroll"><table><thead><tr><th>Exercise</th><th>Kind</th><th>Phase</th><th>Status</th><th>Your solution</th><th>Grade</th><th>Feedback</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`
    : `<div class="card"><p>No exercises have been set yet. Each Build and Break session adds its exercises here, with your solution and its grade beside it.</p><p class="muted">The <a href="#roadmap">roadmap</a> lists what every phase will ask you to build and break.</p></div>`;
  return `<h1>Exercises</h1>${body}`;
}

function viewGaps(): string {
  const open = openGaps().sort((a: any, b: any) => String(a.reviewDue).localeCompare(String(b.reviewDue)));
  const closed = state.progress.gaps.filter((g: any) => g.resolved);
  const row = (g: any, resolved: boolean) => `<tr><td><b>${esc(g.topic)}</b>${g.notes ? `<br><span class="muted">${esc(g.notes)}</span>` : ""}</td>
    <td>${esc(g.source || "")}</td><td class="mono">${esc(g.noted || "")}</td>
    <td>${resolved ? `<span class="mono">${esc(g.resolved)}</span>` : (!g.reviewDue || g.reviewDue <= state.today ? pill("warn", "Due now") : `<span class="mono">${esc(g.reviewDue)}</span>`)}</td>
    <td><button class="quiet" data-gap="${esc(g.id)}" data-resolved="${resolved ? "0" : "1"}">${resolved ? "Reopen" : "Mark resolved"}</button></td></tr>`;
  return `<h1>Knowledge gaps</h1>
  <p class="muted">Topics that a quiz or an explain-back showed to be shaky. They come back in later quizzes until they stick.</p>
  <div class="card"><h2>Open</h2>${open.length
    ? `<div class="scroll"><table><thead><tr><th>Topic</th><th>Found in</th><th>Noted</th><th>Review due</th><th></th></tr></thead><tbody>${open.map((g: any) => row(g, false)).join("")}</tbody></table></div>`
    : `<p>No open gaps. They are recorded here after each quiz, or you can add one yourself.</p>`}</div>
  <div class="card"><h2>Add a gap yourself</h2>
    <form class="grid" data-form="gapAdd">
      <label class="field wide">Topic<input type="text" name="topic" id="gap-topic" maxlength="200" required></label>
      <label class="field wide">What is unclear<textarea name="notes" id="gap-notes"></textarea></label>
      <div class="wide row"><button type="submit">Add gap</button><span class="error" role="alert"></span></div>
    </form></div>
  ${closed.length ? `<div class="card"><h2>Resolved</h2><div class="scroll"><table><thead><tr><th>Topic</th><th>Found in</th><th>Noted</th><th>Resolved</th><th></th></tr></thead><tbody>${closed.map((g: any) => row(g, true)).join("")}</tbody></table></div></div>` : ""}`;
}

function viewHistory(): string {
  const done = slots.filter((s) => isDone(s.id)).map((s) => ({ s, e: state.progress.sessions[s.id] }))
    .sort((a, b) => String(b.e.date).localeCompare(String(a.e.date)) || b.s.index - a.s.index);
  if (!done.length) return `<h1>History</h1><div class="card"><p>No sessions logged yet. Complete your first session on the <a href="#today">Today</a> screen and it appears here.</p></div>`;
  const quizzes = done.filter((d) => d.e.quiz);
  const avg = quizzes.length ? Math.round((quizzes.reduce((a, d) => a + d.e.quiz.score / d.e.quiz.total, 0) / quizzes.length) * 100) + "%" : "none yet";
  return `<h1>History</h1>
  <div class="tiles">
    <div class="tile"><small>Sessions logged</small><b>${done.length}</b></div>
    <div class="tile"><small>Hours</small><b>${hoursLogged()}</b></div>
    <div class="tile"><small>Average quiz score</small><b>${avg}</b></div>
    <div class="tile"><small>Started</small><b>${esc(state.progress.startDate)}</b></div>
  </div>
  <div class="card scroll"><table><thead><tr><th>Date</th><th>#</th><th>Session</th><th class="num">Hours</th><th class="num">Quiz</th><th>Notes</th><th></th></tr></thead><tbody>
  ${done.map(({ s, e }) => `<tr><td class="mono">${esc(e.date)}</td><td class="mono">${s.index + 1}</td>
    <td>${esc(slotTitle(s))}<br><span class="muted">Phase ${s.phase.n}: ${esc(s.phase.name)}</span></td>
    <td class="num">${esc(e.hours)}</td><td class="num">${e.quiz ? `${esc(e.quiz.score)}/${esc(e.quiz.total)}` : ""}</td><td>${esc(e.notes || "")}</td>
    <td><button class="quiet" data-reopen="${esc(s.id)}">Undo</button></td></tr>`).join("")}
  </tbody></table></div>`;
}

function viewPortfolio(): string {
  const items = state.progress.portfolio;
  return `<h1>Portfolio</h1>
  <p class="muted">Tools you built and write-ups you wrote. This list is private; only what you publish yourself is public.</p>
  ${items.length
    ? `<div class="card scroll"><table><thead><tr><th>Item</th><th>Type</th><th>Phase</th><th>Where</th><th>Published</th></tr></thead><tbody>${items.map((i: any) =>
        `<tr><td>${esc(i.title)}</td><td>${esc(i.type || "")}</td><td>${esc(i.phase ?? "")}</td><td class="mono">${esc(i.location || "")}</td><td>${i.published ? pill("done", "Published") : pill("pending", "Private")}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="card"><p>Nothing yet. Your first tool and first write-up arrive in Phase 1.</p></div>`}`;
}

function viewGuide(): string {
  const h = state.course.sessionHours;
  const steps = (items: string[]) => `<ol class="steps">${items.map((i) => `<li>${i}</li>`).join("")}</ol>`;
  return `<h1>How it works</h1>
  <p class="muted">The course is ${slots.length} sessions of about ${h} hours. You study with an AI mentor that writes each lesson for you, sets exercises, gives hints, grades your work and keeps this tracker up to date.</p>
  <div class="card"><h2>Starting a session</h2>${steps([
    "Start the tracker with <code>npm start</code> and open the <a href=\"#today\">Today</a> screen. It shows your next session and its checklist.",
    "Open this folder in Claude Code and say <b>start the next session</b>.",
    "Your mentor reads your progress, writes the lesson and sets any exercises. They appear here under <a href=\"#lessons\">Lessons</a> and <a href=\"#exercises\">Exercises</a>.",
  ])}</div>
  <div class="card"><h2>During a session</h2>${steps([
    "Read the lesson in this app and tick tasks off on the Today screen.",
    "Ask questions, take quizzes and explain topics back in the chat with your mentor.",
    "Save your code and write-ups under <code>my/work/</code>. Your mentor reviews them there.",
    "For labs, work in your own lab machines or on the practice platform, and paste output to your mentor when you are stuck or done.",
  ])}</div>
  <div class="card"><h2>Ending a session</h2>${steps([
    "Tell your mentor you are done and roughly how long it took.",
    "Your mentor records the session, your quiz score, any knowledge gaps, exercise grades and new portfolio items.",
    "Switch screens here and everything is up to date. <a href=\"#today\">Today</a> shows what comes next.",
  ])}</div>
  <div class="card"><h2>The three kinds of session</h2>
    <div class="scroll"><table><thead><tr><th>Kind</th><th>What you do</th></tr></thead><tbody>
      <tr><td><b>Understand</b></td><td>A warm-up quiz, then you read the lesson, read one short primary source and explain the topic back.</td></tr>
      <tr><td><b>Build</b></td><td>You get a specification and build it yourself. Hints come in small steps, never the answer first. Your mentor reviews the result.</td></tr>
      <tr><td><b>Break and review</b></td><td>You attack a lab target, write up what you found and how to fix it, and take a closing quiz.</td></tr>
    </tbody></table></div>
    <p class="muted">The last session of each phase is a checkpoint: a practical challenge, a quiz and a mock interview, done without AI help.</p></div>
  <div class="card"><h2>Time is flexible</h2><ul>
    <li>Progress is counted in sessions, not dates. Hours studied divided by ${h} gives sessions.</li>
    <li>A long day is several sessions: tell your mentor at the start and it prepares a full topic plus a longer lab.</li>
    <li>A short evening still counts. Stop at a natural point and the session stays open.</li>
    <li>The <a href="#roadmap">Roadmap</a> forecasts your finish date from your real pace.</li>
  </ul></div>
  <div class="card"><h2>What is private</h2><ul>
    <li><code>course/</code> and <code>app/</code> are the shared course: the plan, lessons, exercises and this tracker.</li>
    <li><code>my/</code> is yours alone: progress, answers, code, grades. It is excluded from Git, so sharing the course never shares your work.</li>
  </ul></div>
  <div class="card"><h2>Rules of the course</h2><ul>
    <li>Try first, ask second. The struggle is where the skill forms.</li>
    <li>Attack only your own lab, platforms built for practice, or targets that gave written permission.</li>
    <li>Studying without a mentor works too: read the lessons, do the exercises, and log sessions yourself from the Today screen.</li>
  </ul></div>`;
}

// ---------- Markdown, small subset: headings, lists, code, quotes, tables, links, bold, italic ----------

function inline(s: string): string {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function markdown(src: string): string {
  const lines = src.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
    } else if (/^#{1,4} /.test(line)) {
      const level = line.indexOf(" ");
      out.push(`<h${level}>${inline(line.slice(level + 1))}</h${level}>`);
      i++;
    } else if (/^\s*([-*]|\d+\.) /.test(line)) {
      const ordered = /^\s*\d+\. /.test(line);
      const items: string[] = [];
      for (; i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i]); i++) items.push(`<li>${inline(lines[i].replace(/^\s*([-*]|\d+\.) /, ""))}</li>`);
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
    } else if (line.startsWith(">")) {
      const quote: string[] = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) quote.push(lines[i].replace(/^> ?/, ""));
      out.push(`<blockquote>${inline(quote.join(" "))}</blockquote>`);
    } else if (line.startsWith("|") && /^\|[\s:|-]+\|$/.test(lines[i + 1] || "")) {
      const cells = (l: string) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(line);
      const rows: string[] = [];
      for (i += 2; i < lines.length && lines[i].startsWith("|"); i++) rows.push(`<tr>${cells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
      out.push(`<div class="scroll"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
    } else if (!line.trim()) {
      i++;
    } else {
      const para: string[] = [];
      for (; i < lines.length && lines[i].trim() && !/^(#{1,4} |```|>|\||\s*([-*]|\d+\.) )/.test(lines[i]); i++) para.push(lines[i]);
      out.push(`<p>${inline(para.join(" "))}</p>`);
    }
  }
  return out.join("\n");
}

// ---------- routing and events ----------

const views: Record<string, () => string> = {
  today: viewToday, roadmap: viewRoadmap, lessons: viewLessons, exercises: viewExercises,
  gaps: viewGaps, history: viewHistory, portfolio: viewPortfolio, guide: viewGuide,
};

async function render() {
  const hash = location.hash.slice(1) || "today";
  const [name, arg] = hash.split("/");
  const section = name === "lesson" ? "lessons" : views[name] ? name : "today";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + section));
  view.innerHTML = name === "lesson" ? await viewLesson(arg || "") : views[section]();
  applyGeometry();
}

view.addEventListener("change", async (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.dataset.task != null) {
    const err = await post("task", { session: t.dataset.session, index: Number(t.dataset.task), done: t.checked });
    if (err) t.checked = !t.checked;
  } else if (t.id === "pace") {
    await post("pace", { pace: Number(t.value) });
    await render();
    document.getElementById("pace")?.focus();
  }
});

view.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const form = ev.target as HTMLFormElement;
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const errorBox = form.querySelector(".error") as HTMLElement;
  let err: string | null = null;
  if (form.dataset.form === "session") {
    err = await post("session", {
      session: form.dataset.session, date: data.date, hours: Number(data.hours), notes: data.notes,
      quizScore: data.quizScore === "" ? null : Number(data.quizScore), quizTotal: data.quizTotal === "" ? null : Number(data.quizTotal),
    });
  } else if (form.dataset.form === "gapAdd") {
    err = await post("gapAdd", { topic: data.topic, notes: data.notes });
  }
  if (err) errorBox.textContent = err;
  else { await render(); view.focus(); }
});

view.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-gap],[data-reopen],[data-jump]");
  if (!t) return;
  if (t.dataset.jump) {
    ev.preventDefault();
    document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: "smooth" });
    return;
  }
  if (t.dataset.gap) await post("gapResolve", { id: t.dataset.gap, resolved: t.dataset.resolved === "1" });
  if (t.dataset.reopen) await post("reopen", { session: t.dataset.reopen });
  await render();
});

// Reload from disk on every navigation, so changes your mentor wrote to the files show up at once.
window.addEventListener("hashchange", async () => { await load(); await render(); });
document.addEventListener("visibilitychange", async () => { if (!document.hidden) { await load(); await render(); } });

load().then(render).catch((e) => { view.innerHTML = `<p class="error">${esc(e.message)}. Is the server still running?</p>`; });
