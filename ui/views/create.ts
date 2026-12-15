// Making a new course: the learner describes themselves, watches the plan being made, and accepts it or asks for changes.
import { call, get } from "../app/api.js";
import { capital } from "../app/labels.js";
import type { Screen } from "../app/screen.js";
import { aiReady, state } from "../app/state.js";
import { forgetDraft, leaveWithoutAsking, view } from "../app/view.js";
import { checkForm, choices, picked, textField, type Choice } from "../components/choices.js";
import { applyGeometry, desc, esc, list, pill } from "../components/html.js";
import { pageHead } from "../components/page-head.js";
import { poll, stepList } from "../components/steps.js";

const head = (sub: string, leaf?: string) => pageHead([["courses", "#courses"], [leaf ?? "new"]], "Create a course", desc(sub));
const ROLE: Record<string, string> = { field: "Reviewer from the field", teaching: "Teaching reviewer" };

const limits = () => state.app.limits;

// The choices on the first screen. What is picked goes to the planner in these words.
const WHY = [["For my job", "Do my current work better"], ["A new career", "Get hired in this field"], ["Just for fun", "A hobby I enjoy"], ["An exam or certificate", "Pass something specific"], ["Everyday life", "Travel, family, home, community"], ["My own project", "Make something I have in mind"]];
const LEVEL = [["Completely new to it", "Start from zero"], ["I have tried it a little", "A few things are familiar"], ["I know the basics", "Skip the first steps"], ["I have real experience", "Fill gaps and go deeper"]];
const TARGET = [["A short first taste", "See whether I like it"], ["Solid basics", "Manage simple things alone"], ["Confident in practice", "Use it without help"], ["Professional level", "Good enough to be paid for it"]];
const APPROACH = [["Mostly by doing", "Short lessons, much practice"], ["A balance of both", "Understand it, then use it"], ["Understanding first", "Know the why before the how"]];
const HOURS = [["2", "1 to 2 hours", "A little at a time"], ["4", "3 to 5 hours", "A few evenings"], ["8", "6 to 10 hours", "A steady pace"], ["15", "More than 10 hours", "A main occupation"]];
const cards = (list: string[][]): Choice[] => list.map(([title, note]) => ({ value: title, title, note }));

/** The estimate next to "Make my plan", for the size picked under "How far do you want to get?". */
export function planCost(target: string | null): string {
  const costs: number[] = state.app?.planCost ?? [], i = TARGET.findIndex(([title]) => title === target);
  if (!costs.length) return "";
  const at = (n: number) => `$${costs[n] % 1 ? costs[n].toFixed(2) : costs[n]}`;
  return i < 0 ? `Estimated at API prices: about ${at(0)} to ${at(costs.length - 1)}, by size` : `Estimated at API prices: about ${at(i)}`;
}

// The answers are kept in this browser while they are given (data-keep, see app/view.ts): leaving the page and coming
// back finds them again, until the plan is asked for.
export function viewCreateForm(): string {
  return `${head("Say what you want to learn and pick what fits you. The plan is built around your answers.")}
  ${aiReady() ? "" : `<div class="card focus"><h2>Connect an AI first</h2><p>The plan and the lessons are written by an AI you connect yourself. <a href="#settings">Open Settings</a></p></div>`}
  <form class="card create" data-form="course" data-keep="create" novalidate>
    ${textField({ name: "goal", label: "What do you want to learn?", rows: 2, min: limits().goalMin, max: limits().goal, placeholder: "For example: Spanish, to talk with patients at work" })}
    ${choices({ name: "reason", label: "Why?", help: "Pick all that apply. This decides what matters most.", options: cards(WHY), several: true, other: limits().answer })}
    ${choices({ name: "level", label: "How much do you know already?", options: cards(LEVEL) })}
    ${choices({ name: "target", label: "How far do you want to get?", options: cards(TARGET) })}
    ${choices({ name: "approach", label: "How do you like to learn?", options: cards(APPROACH) })}
    ${choices({ name: "hours", label: "How much time do you have a week?", options: HOURS.map(([value, title, note]) => ({ value, title, note })) })}
    ${textField({ name: "background", label: "About you", optional: true, help: "Your job, education, skills or hobbies. Lessons take their examples from the world you know.", rows: 3, max: limits().background, placeholder: "For example: nurse in an emergency department, school French, plays guitar" })}
    <div class="row"><button type="submit" ${aiReady() ? "" : "disabled"}>Make my plan</button><span class="cost" data-plan-cost aria-live="polite">${planCost(null)}</span><span class="error" role="alert"></span></div>
    <p class="muted">Your answers go to the AI you connected, and stay on this computer otherwise. Web searches are only about the subject. A plan takes about eleven requests and often more than half an hour; you can close the app and continue later. With the claude command the cost comes out of your subscription's allowance instead of a bill. Settings shows what was used.</p>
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
    <form class="card" data-form="draftChange" novalidate data-draft-id="${esc(d.id)}"><h2>Something you would change?</h2>
      ${choices({ name: "wish", label: "Pick what you would like", options: ["More practice, less theory", "More theory first", "A slower start", "Skip what I know already", "Go deeper", "A shorter course", "Shorter sessions"].map((title) => ({ value: title, title })), several: true, optional: true })}
      ${textField({ name: "request", label: "In your own words", optional: true, rows: 2, max: limits().request, placeholder: "For example: more speaking early on" })}
      <div class="row"><button type="submit">Change the plan</button><span class="error" role="alert"></span></div></form>
    <h2>How this plan was checked</h2>
    <div class="stack">${d.rounds.map(round).join("")}
      <details class="card"><summary>${d.sources.length} source${d.sources.length === 1 ? "" : "s"} used</summary><ul>${d.sources.map((s: any) => `<li>${/^https?:\/\//.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : esc(s.title)}</li>`).join("")}</ul></details></div>`;
}

function body(d: any): string {
  const error = `<span class="error" role="alert"></span>`;
  if (d.status === "ready") return ready(d);
  if (d.status === "waiting") return `<form class="card focus" data-form="draftAnswer" novalidate data-draft-id="${esc(d.id)}"><h2>A few questions first</h2><p class="muted">Your answers change the plan.</p>
    ${d.questions.map((q: any, i: number) => choices({ name: `q${i}`, label: q.question, help: q.why, several: q.several, other: limits().answer,
      options: [...(q.options ?? []).map((title: string) => ({ value: title, title })), { value: "Not sure; decide for me", title: "Not sure", note: "Decide for me" }] })).join("")}
    <div class="row"><button type="submit">Continue</button>${error}</div></form>`;
  const steps = d.changing ? [...d.steps, { label: "Making the changes you asked for", state: d.status === "running" ? "current" : "pending" }] : d.steps;
  const running = d.status === "running";
  return `<div class="card focus"><h2>${running ? "Your plan is being made" : d.status === "failed" ? "The plan could not be finished yet" : "Paused"}</h2>
    ${d.error ? `<p class="error">${esc(capital(d.error))}.</p>` : ""}
    <p class="muted">${running ? "You can leave this page or close the app. Finished steps are saved." : "Everything up to the marked steps is saved. Continuing does not repeat them."}</p>
    ${stepList(steps)}
    <div class="row">${running ? `<button type="button" class="quiet" data-draft-stop="${esc(d.id)}">Stop</button>` : `<button type="button" data-draft-resume="${esc(d.id)}">Continue</button><button type="button" class="quiet" data-draft-remove="${esc(d.id)}">Throw it away</button>`}${error}</div></div>
    <div class="card"><p class="label">You wrote</p><p>${esc(d.about.goal)}</p><p class="muted">${esc([d.about.reason, d.about.level, d.about.target, d.about.approach].filter(Boolean).join(" · "))}</p></div>`;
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
  if (draftAccept || draftRemove) leaveWithoutAsking(); // the plan's own change form is no longer wanted
  if (draftAccept) { location.hash = "#progress"; location.reload(); }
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
  const missing = checkForm(form);
  if (missing) return missing;
  const fd = new FormData(form), s = (k: string) => String(fd.get(k) ?? "").trim();
  if (form.dataset.form === "course") {
    const { data, error } = await call("draftCreate", { goal: s("goal"), reason: picked(form, "reason"), level: picked(form, "level"), target: picked(form, "target"), approach: picked(form, "approach"), background: s("background"), hours: Number(fd.get("hours")) });
    if (!error) { forgetDraft(form); location.hash = "#create/" + data.id; } // sent: the answers kept meanwhile go
    return error;
  }
  const id = form.dataset.draftId!;
  let error: string | null;
  if (form.dataset.form === "draftAnswer") ({ error } = await call("draftAnswer", { id, answers: [...form.querySelectorAll<HTMLElement>("fieldset.choices")].map((f) => picked(form, f.dataset.name!)) }));
  else {
    const request = [picked(form, "wish"), s("request")].filter(Boolean).join(". ");
    if (!request) return "Pick a card or write what you would change";
    ({ error } = await call("draftChange", { id, request }));
  }
  if (!error) { await redraw(id); scrollTo(0, 0); }
  return error;
}
