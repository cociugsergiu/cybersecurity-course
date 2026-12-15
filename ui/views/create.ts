// Making a new course: the learner describes themselves, watches the plan being made, and accepts it or asks for changes.
import { call, get } from "../app/api.js";
import { capital } from "../app/labels.js";
import type { Screen } from "../app/screen.js";
import { aiReady } from "../app/state.js";
import { view } from "../app/view.js";
import { applyGeometry, desc, esc, list, pill } from "../components/html.js";
import { pageHead } from "../components/page-head.js";
import { poll, stepList } from "../components/steps.js";

const head = (sub: string, leaf?: string) => pageHead([["courses", "#courses"], [leaf ?? "new"]], "Create a course", desc(sub));
const ROLE: Record<string, string> = { field: "Reviewer from the field", teaching: "Teaching reviewer" };

export function viewCreateForm(): string {
  return `${head("Tell the planner who you are and where you want to get. A few sentences each are enough.")}
  ${aiReady() ? "" : `<div class="card focus"><h2>Connect an AI first</h2><p>The plan and the lessons are written by an AI you connect yourself. <a href="#settings">Open Settings</a></p></div>`}
  <form class="card" data-form="course">
    <label class="field">About you<span class="help">Your education, job, skills and hobbies. This decides where the course starts and which examples it uses.</span>
      <textarea name="background" rows="5" maxlength="4000" required placeholder="I am a nurse in a busy emergency department. I finished school with French, I play guitar, and I travel a lot."></textarea></label>
    <label class="field">What do you want to learn?<textarea name="goal" rows="3" maxlength="1500" required placeholder="Spanish, well enough to talk with patients and their families"></textarea></label>
    <label class="field">Why?<span class="help">The reason decides what matters most and when you are done.</span>
      <textarea name="reason" rows="3" maxlength="1500" required placeholder="Many of my patients speak only Spanish, and I want to work in Spain for a year"></textarea></label>
    <label class="field">Hours a week<input type="number" name="hours" class="short" min="1" max="60" step="0.5" value="5" required></label>
    <div class="row"><button type="submit" ${aiReady() ? "" : "disabled"}>Make my plan</button><span class="error" role="alert"></span></div>
    <p class="muted">What you write here goes to the AI you connected, and stays on this computer otherwise. Web searches are only about the subject. Planning takes a while and makes about nine requests. You can close the app and continue later.</p>
  </form>`;
}

const planTable = (p: any) => {
  let n = 0;
  return p.phases.map((f: any) => { const from = n + 1; n += f.sessions; return `<details class="card phase" data-cat="${(Object.keys(p.categories).indexOf(f.category) % 6) + 1}">
    <summary><span class="pnum">PHASE ${esc(f.n)}</span> ${esc(f.name)} <span class="muted">· sessions ${from} to ${n}</span></summary>
    <p class="muted">${esc(f.why)}</p><div class="cols">${["understand", "build", "break"].map((k) => `<div><p class="label">${esc(p.kinds[k].short)}</p>${list(f[k])}</div>`).join("")}<div><p class="label">Checkpoint</p><p>${esc(f.checkpoint)}</p></div></div></details>`; }).join("");
};

function ready(d: any): string {
  const p = d.plan, total = p.phases.reduce((n: number, f: any) => n + f.sessions, 0), weeks = Math.round(total / p.defaultPace);
  const round = (items: any[], i: number) => `<details class="card"><summary>Review ${i + 1}: ${items.length ? `${items.length} point${items.length === 1 ? "" : "s"} raised, ${items.filter((x) => x.changed).length} led to a change` : "nothing to change"}</summary>
    ${d.verdicts[i].map((v: any) => `<p><b>${ROLE[v.role]}.</b> ${esc(v.verdict)}</p>`).join("")}
    ${items.length ? `<ul class="reviewlist">${items.map((x) => `<li>${pill(x.changed ? "done" : "pending", x.changed ? "Changed" : "Kept")}<span><span>${esc(x.problem)}</span><br><span class="muted">${esc(x.answer)}</span></span></li>`).join("")}</ul>` : ""}</details>`;
  return `<div class="card focus"><p class="label">Your plan</p><h2>${esc(p.title)}</h2>
      <p>${p.phases.length} phases, ${total} sessions of about ${esc(p.sessionHours)} hours. At ${esc(p.defaultPace)} a week that is about ${weeks} weeks.</p>
      ${p.milestones.length ? `<ul>${p.milestones.map((m: any) => `<li>After session ${esc(m.afterSession)}: ${esc(m.text)}</li>`).join("")}</ul>` : ""}
      <p class="muted">Look: ${esc(capital(p.theme.style))}. You can stay with a slower or faster pace later; nothing has a date.</p>
      <div class="row"><button type="button" data-draft-accept="${esc(d.id)}">Start this course</button><button type="button" class="quiet" data-draft-remove="${esc(d.id)}">Throw it away</button><span class="error" role="alert"></span></div></div>
    ${d.changes.map((c: any) => `<div class="card"><p class="label">You asked</p><p>${esc(c.request)}</p><p class="muted">${esc(c.answer)}</p></div>`).join("")}
    <div class="stack">${planTable(p)}</div>
    <form class="card" data-form="draftChange" data-draft-id="${esc(d.id)}"><h2>Something you would change?</h2>
      <label class="field">Say it in your own words<textarea name="request" rows="3" maxlength="2000" required placeholder="More speaking early on, and less grammar theory"></textarea></label>
      <div class="row"><button type="submit">Change the plan</button><span class="error" role="alert"></span></div></form>
    <h2>How this plan was checked</h2>
    <div class="stack">${d.rounds.map(round).join("")}
      <details class="card"><summary>${d.sources.length} source${d.sources.length === 1 ? "" : "s"} used</summary><ul>${d.sources.map((s: any) => `<li>${/^https?:\/\//.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : esc(s.title)}</li>`).join("")}</ul></details></div>`;
}

function body(d: any): string {
  const error = `<span class="error" role="alert"></span>`;
  if (d.status === "ready") return ready(d);
  if (d.status === "waiting") return `<form class="card focus" data-form="draftAnswer" data-draft-id="${esc(d.id)}"><h2>A few questions first</h2><p class="muted">The answers would change the plan. Leave one empty if you do not know.</p>
    ${d.questions.map((q: any) => `<label class="field"><b>${esc(q.question)}</b><span class="help">${esc(q.why)}</span><textarea name="answer" rows="2" maxlength="1500"></textarea></label>`).join("")}
    <div class="row"><button type="submit">Continue</button>${error}</div></form>`;
  const steps = d.changing ? [...d.steps, { label: "Making the changes you asked for", state: d.status === "running" ? "current" : "pending" }] : d.steps;
  const running = d.status === "running";
  return `<div class="card focus"><h2>${running ? "Your plan is being made" : d.status === "failed" ? "The plan could not be finished yet" : "Paused"}</h2>
    ${d.error ? `<p class="error">${esc(capital(d.error))}.</p>` : ""}
    <p class="muted">${running ? "You can leave this page or close the app. Finished steps are saved." : "Everything up to the marked steps is saved. Continuing does not repeat them."}</p>
    ${stepList(steps)}
    <div class="row">${running ? `<button type="button" class="quiet" data-draft-stop="${esc(d.id)}">Stop</button>` : `<button type="button" data-draft-resume="${esc(d.id)}">Continue</button><button type="button" class="quiet" data-draft-remove="${esc(d.id)}">Throw it away</button>`}${error}</div></div>
    <div class="card"><p class="label">You wrote</p><p>${esc(d.about.goal)}</p><p class="muted">${esc(d.about.reason)}</p></div>`;
}

export async function viewDraft(id: string): Promise<Screen> {
  const d = await get("draft?id=" + encodeURIComponent(id));
  if (!d) return `${head("This plan does not exist any more.", "plan")}<p><a href="#courses">All courses</a></p>`;
  const html = `${head(d.status === "ready" ? "Read it through. Nothing starts until you say so." : "Research, a first plan, then two rounds of independent reviews.", "plan")}<div class="stack" data-draft>${body(d)}</div>`;
  return { html, mounted: () => { if (d.status === "running") follow(id, JSON.stringify(d)); } };
}

function follow(id: string, shown: string) {
  poll(async () => {
    const d = await get("draft?id=" + encodeURIComponent(id));
    const box = view.querySelector<HTMLElement>("[data-draft]");
    if (!d || !box) return Boolean(box);
    const now = JSON.stringify(d);
    if (now !== shown) { shown = now; box.innerHTML = body(d); applyGeometry(box); }
    return d.status === "running";
  });
}

export async function draftAction(t: HTMLElement): Promise<string | null> {
  const { draftAccept, draftStop, draftResume, draftRemove } = t.dataset;
  if (draftRemove && !confirm("Throw this plan away? It cannot be brought back.")) return null;
  const [name, id] = draftAccept ? ["draftAccept", draftAccept] : draftStop ? ["draftStop", draftStop] : draftResume ? ["draftResume", draftResume] : ["draftRemove", draftRemove];
  const { error } = await call(name, { id });
  if (error) return error;
  if (draftAccept) { location.hash = "#today"; location.reload(); }
  else if (draftRemove) location.hash = "#courses";
  else redraw(id!);
  return null;
}

/** Shows the plan again after something about it changed. */
async function redraw(id: string) {
  const d = await get("draft?id=" + encodeURIComponent(id)), box = view.querySelector<HTMLElement>("[data-draft]");
  if (!d || !box) return;
  box.innerHTML = body(d);
  applyGeometry(box);
  follow(id, JSON.stringify(d)); // a stop takes a moment to arrive, so keep looking
}

/** The forms of these screens. Returns an error to show, or null. */
export async function createSubmit(form: HTMLFormElement): Promise<string | null> {
  const fd = new FormData(form), s = (k: string) => String(fd.get(k) ?? "");
  if (form.dataset.form === "course") {
    const { data, error } = await call("draftCreate", { background: s("background"), goal: s("goal"), reason: s("reason"), hours: Number(fd.get("hours")) });
    if (!error) location.hash = "#create/" + data.id;
    return error;
  }
  const id = form.dataset.draftId!;
  const { error } = form.dataset.form === "draftAnswer" ? await call("draftAnswer", { id, answers: fd.getAll("answer").map(String) }) : await call("draftChange", { id, request: s("request") });
  if (!error) { await redraw(id); scrollTo(0, 0); }
  return error;
}
