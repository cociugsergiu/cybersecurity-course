// Tracker front end. Plain TypeScript, no framework; the server strips the types before sending it.
// Rule for this file: every piece of data goes through esc() before it becomes HTML,
// and no inline styles are used (the Content-Security-Policy forbids them).

import { fxToday, fxStop, fxBurst, fxRipple, fxFadeOut, fxPageRain } from "./fx.js";

type State = { course: any; progress: any; today: string; lessonExercises: any[]; bonus: any; assessor: boolean; serverCode?: string; diskCode?: string };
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
  // A server started before its code was last changed sends old-shaped data (or no fingerprint at all).
  // Fill the gaps so nothing breaks, and say once, plainly, that it needs a restart.
  const flags = Number(state.progress?.flagsFound) || 0;
  state.bonus ??= { perLab: 20, unlocked: Math.floor(flags / 20), labs: [], generating: false, missing: true };
  staleServer(!state.serverCode || state.serverCode !== state.diskCode);
  // course.json is shared between learners, so nothing from it is trusted as markup. Numbers are forced to numbers here;
  // every text field goes through esc() where it is used.
  state.course.sessionHours = Number(state.course.sessionHours) || 2.5;
  for (const m of state.course.milestones) m.afterSession = Number(m.afterSession) || 0;
  slots = [];
  for (const phase of state.course.phases) {
    phase.n = Number(phase.n) || 0;
    phase.sessions = Math.max(0, Math.floor(Number(phase.sessions) || 0));
    for (let k = 1; k <= phase.sessions; k++) {
      const id = `${phase.id}-s${k}`;
      slots.push({ id, phase, k, index: slots.length, plan: (phase.plan || []).find((p: any) => p.id === id) || null });
    }
  }
}

// A small fixed notice at the bottom of the window, so the page layout does not move.
function staleServer(stale: boolean) {
  let box = document.getElementById("stale");
  if (!stale) { box?.remove(); return; }
  if (box) return;
  box = document.createElement("div");
  box.id = "stale";
  box.setAttribute("role", "alert");
  box.innerHTML = `<b>Restart the tracker.</b> Its server is still running older code than this page, so some features will not work. In the terminal where it runs, press Ctrl+C, then run <code>npm start</code> again.`;
  document.body.append(box);
}

async function post(action: string, body: object): Promise<string | null> {
  return (await call(action, body)).error;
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

// key: gives the pill a ticker identity, so it rolls when its text has changed since it was last on screen.
const pill = (status: string, text: string, key = "") => `<span class="pill ${esc(status)}"${key ? ` data-ticker="${esc(key)}"` : ""}>${esc(text)}</span>`;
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

// ---------- game layer: rank, streak, radar, small text animations ----------
// All of it is derived from the same progress data as the rest of the page. The only things stored are the count of
// flags found (in the progress file) and what was on screen last time (in this browser), so a change is animated once.

const RANKS = ["Newcomer", "Threat modeler", "Shell native", "Packet reader", "Web breaker", "Cipher smith", "Identity guard", "Machine whisperer",
  "Binary breaker", "Network cartographer", "Operator", "Detection engineer", "Cloud warden", "Risk translator", "Practitioner"];
const CAT_HUE: Record<string, number> = { found: 225, attack: 12, defend: 160, career: 270 };
const motionOK = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;

// The rank rises each time a whole phase is behind you.
function rankLine(): string {
  const phases = state.course.phases;
  const finished = phases.filter((p: any) => phaseDone(p) >= p.sessions).length;
  // The next rank arrives with the last session of the first phase that is still unfinished.
  let upTo = 0, nextAt = 0;
  for (const p of phases) { upTo += p.sessions; if (phaseDone(p) < p.sessions) { nextAt = upTo; break; } }
  const flags = Number(state.progress.flagsFound) || 0;
  return `<p class="rank"><span class="badge" data-ticker="rank">${esc(RANKS[Math.min(finished, RANKS.length - 1)])}</span>
    <span class="muted" data-ticker="rank-next">${nextAt ? `Next rank at session ${nextAt}: ${esc(RANKS[Math.min(finished + 1, RANKS.length - 1)])}` : "Top rank reached"}</span>
    ${motionOK() || flags ? flagsLine(flags) : ""}</p>`;
}

// ---------- flags and bonus labs ----------
// Every PER_LAB flags unlock a short bonus lab, built by Claude Code from past lessons and open gaps.

const perLab = () => Number(state.bonus?.perLab) || 20;
const labsUnlocked = () => Math.floor((Number(state.progress.flagsFound) || 0) / perLab());
// A lab is waiting when the flags unlocked one that is not built yet, or a built one is not finished.
const bonusWaiting = () => labsUnlocked() > (state.bonus?.labs.length ?? 0) || (state.bonus?.labs ?? []).some((l: any) => l.done < l.total);

function flagsLine(flags: number): string {
  const into = flags % perLab(), filled = Math.round((into / perLab()) * 12);
  return `<span class="flaggroup"><span class="muted flags has-ctip" tabindex="0" aria-describedby="flags-tip">Flags found: <b data-flags>${flags}</b>
    <span class="ctip" role="tooltip" id="flags-tip">
      <span class="ctip-head">root@course:~$ man flags</span>
      <span>Now and then a <code>flag{…}</code> surfaces in the page background. Click it before it fades to capture it.</span>
      <span>Every ${perLab()} flags unlock a <b>bonus lab</b>: a quick mission built from your past lessons and open gaps, with a twist. Finish it to decrypt a true story from security history.</span>
      <span class="ctip-bar" aria-label="${into} of ${perLab()} flags toward the next lab">[${"█".repeat(filled)}${"░".repeat(12 - filled)}] ${into}/${perLab()}</span>
    </span></span>
    ${bonusWaiting() ? `<a class="bonusbtn" href="#bonus">${icon("flag")}<span>Bonus lab ready</span></a>` : ""}</span>`;
}

const BUILD_STEPS = ["Scanning your past lessons", "Tracing your open gaps", "Picking a twist", "Digging through security history", "Hiding the answers on the server"];

function viewBonus(): string {
  const b = state.bonus, flags = Number(state.progress.flagsFound) || 0, n = b.labs.length + 1;
  const labs = b.labs.map((l: any) => {
    const st = l.done >= l.total ? "done" : l.done ? "current" : "pending";
    return `<a class="card excard" href="#bonus/${esc(l.id)}">${icon("flag")}<span class="stack"><h3>Lab ${esc(l.n)}: ${esc(l.title)}</h3>
      <span class="muted">${esc(l.done)} of ${esc(l.total)} done · about ${esc(l.minutes)} minutes</span></span>${pill(st, st === "done" ? "Complete" : st === "current" ? "In progress" : "New")}</a>`;
  }).join("");
  let next: string;
  if (labsUnlocked() >= n) {
    next = `<div class="card focus bonusmake"><p class="label">Unlocked with ${n * perLab()} flags</p><h2>Bonus lab ${n} is waiting</h2>
      <p>It is written for you from your finished lessons and open knowledge gaps: a few quick exercises with a twist, and a fun fact from security history as the prize.</p>
      ${b.missing ? `<p class="muted">The tracker server needs a restart before it can build labs: press Ctrl+C where it runs, then <code>npm start</code>.</p>`
        : b.generating ? `<p class="muted">It is being built right now. Come back in a minute.</p>`
        : state.assessor ? `<div class="row"><button type="button" data-bonus-make>Build my lab</button><span class="error" role="alert"></span></div><p class="gen mono" aria-live="polite"></p>`
        : `<p class="muted">The <code>claude</code> command was not found on this computer, so the app cannot build it. Ask your mentor in chat: “write bonus lab ${n}”.</p>`}</div>`;
  } else {
    next = `<div class="card"><h2>Next lab at ${n * perLab()} flags</h2><p class="muted">You have ${flags}. Flags appear now and then in the page background; click one before it fades.</p>
      <div class="meter"><span data-w="${((flags % perLab()) / perLab()) * 100}"></span></div></div>`;
  }
  return `${pageHead([["bonus"]], "Bonus labs", desc("Rewards for the flags you find. Each is a short mission on what you have already studied, aimed at the topics that were shaky."))}
    <div class="stack">${next}${labs}</div>`;
}

async function buildBonus(button: HTMLButtonElement) {
  const card = button.closest(".card")!, status = card.querySelector<HTMLElement>(".gen")!, errorBox = card.querySelector<HTMLElement>(".error")!;
  button.disabled = true;
  errorBox.textContent = "";
  let step = 0;
  const show = () => { status.textContent = `> ${BUILD_STEPS[step++ % BUILD_STEPS.length]}…`; scramble(status, "01<>{}#$%&/\\=+"); };
  show();
  const timer = setInterval(show, 4000);
  const { data, error } = await call("bonusCreate", {});
  clearInterval(timer);
  if (error) { errorBox.textContent = error; status.textContent = ""; button.disabled = false; return; }
  location.hash = "#bonus/" + data.id;
}

function funFact(data: any): string {
  if (data.funFact) return `<div class="funfact open"><p class="label">${icon("bulb")} Fun fact decrypted</p><h3 data-ff-title>${esc(data.funFact.title)}</h3><p data-ff-text>${inline(data.funFact.text)}</p></div>`;
  const noise = Array.from({ length: 180 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("").replace(/(.{4})/g, "$1 ");
  return `<div class="funfact locked"><p class="label">${icon("lock")} Encrypted fun fact</p><p class="cipher mono" aria-hidden="true">${noise}</p><p class="muted">Finish every exercise in this lab to decrypt it.</p></div>`;
}

async function viewBonusLab(id: string): Promise<string> {
  bonusComplete = false;
  const res = await fetch("/api/bonus?id=" + encodeURIComponent(id));
  if (!res.ok) return pageHead([["bonus", "#bonus"], [id]], "Bonus lab", `<p class="muted">This bonus lab does not exist. <a href="#bonus">All bonus labs</a></p>`);
  const data = await res.json();
  bonusComplete = Boolean(data.complete);
  afterRender = () => {
    lesson = { session: data.session, exercises: new Map(data.exercises.map((e: any) => [e.id, e])) };
    for (const v of data.exercises) paintExercise(v);
  };
  const sub = `<p class="row"><span class="muted">Bonus lab ${esc(data.n)} · about ${esc(data.minutes)} minutes</span>${data.complete ? pill("done", "Lab complete") : `<span data-lab-state></span>`}</p>`;
  return `${pageHead([["bonus", "#bonus"], [`lab-${data.n}`]], data.title, sub)}<article class="sheet bonuslab">
    <p class="label">Mission briefing</p>
    <div class="prose">${markdown(data.story)}${data.exercises.map((e: any) => `<div class="ex card" id="ex-${esc(e.id)}" tabindex="-1" aria-live="polite"></div>`).join("")}</div>
    <div data-funfact>${funFact(data)}</div></article>`;
}

// After an answer: when the last exercise of a bonus lab is finished, the fun fact decrypts in place.
async function checkBonusFinished() {
  const current = lesson;
  if (!current?.session.startsWith("bonus-") || ![...current.exercises.values()].every((e: any) => e.status === "done" || e.status === "shown")) return;
  const box = view.querySelector<HTMLElement>("[data-funfact]");
  if (!box || box.querySelector(".open")) return;
  const res = await fetch("/api/bonus?id=" + encodeURIComponent(current.session));
  if (!res.ok || lesson !== current) return;
  box.innerHTML = funFact(await res.json());
  const title = box.querySelector<HTMLElement>("[data-ff-title]"), text = box.querySelector<HTMLElement>("[data-ff-text]");
  if (title) scramble(title, "0123456789abcdef");
  if (text) typeOut(text);
  const state = view.querySelector<HTMLElement>("[data-lab-state]");
  if (state) state.outerHTML = pill("done", "Lab complete");
  bonusBackground(current.session, true, true);
  const at = box.getBoundingClientRect();
  fxRipple(at.left + at.width / 2, at.top + at.height / 2, 45);
}

// Weeks in a row with at least one logged session. A week still open keeps the streak alive.
function streak(): { weeks: number; safe: boolean } {
  const week = (d: string) => Math.floor((Date.parse(d + "T00:00:00Z") / 86400000 + 3) / 7); // calendar weeks, Monday to Sunday, in any time zone
  const active = new Set(Object.values(state.progress.sessions).map((s: any) => week(String(s.date))));
  const now = week(state.today);
  const safe = active.has(now);
  let w = safe ? now : now - 1, weeks = 0;
  while (active.has(w)) { weeks++; w--; }
  return { weeks, safe };
}

function streakTile(): string {
  const { weeks, safe } = streak();
  const note = !weeks ? "log a session to light it" : safe ? "this week is done" : "study this week to keep it";
  return `<div class="tile streak"><small>Streak</small><b><span data-ticker="streak">${weeks}</span> <span class="muted">week${weeks === 1 ? "" : "s"}</span></b><small data-ticker="streak-note">${note}</small>
    <span class="flame" data-heat="${Math.min(5, weeks)}" data-state="${!weeks ? "out" : safe ? "lit" : "low"}" aria-hidden="true"></span></div>`;
}

const hash = (s: unknown) => [...String(s ?? "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Open gaps as blips: the closer to the centre, the sooner the review.
function radar(): string {
  const isDue = (g: any) => !g.reviewDue || g.reviewDue <= state.today;
  const blips = [...openGaps()].sort((a: any, b: any) => Number(isDue(b)) - Number(isDue(a))).slice(0, 14).map((g: any) => { // due ones first, so none is cut off
    const due = !g.reviewDue || g.reviewDue <= state.today;
    const days = due ? 0 : Math.max(1, daysBetween(state.today, g.reviewDue));
    const r = due ? 7 + (hash(g.id) % 7) : Math.min(27, 15 + days / 3);
    const a = ((hash(g.id) % 360) * Math.PI) / 180;
    return `<circle class="blip ${due ? "due" : ""}" data-blip="${esc(g.id)}" cx="${(r * Math.cos(a)).toFixed(1)}" cy="${(r * Math.sin(a)).toFixed(1)}" r="${due ? 2.4 : 1.8}"><title>${esc(g.topic)}${due ? " (due now)" : ""}</title></circle>`;
  }).join("");
  return `<svg class="radar" viewBox="-32 -32 64 64" role="img" aria-label="Knowledge gaps: ${openGaps().length} open, ${dueGaps().length} due">
    <circle class="ring" r="30"/><circle class="ring" r="20"/><circle class="ring" r="10"/><path class="sweep" d="M0 0 L0 -30 A30 30 0 0 1 21.2 -21.2 Z"/>${blips}</svg>`;
}

// Text that settles into place from random characters, like a split-flap board.
// While a text is animated, the element holds two copies: the real text, visible only to screen readers, and the moving
// one, hidden from them. A screen reader therefore hears the finished text once, never the half-built versions.
function stage(el: HTMLElement, final: string): HTMLElement {
  const real = document.createElement("span"), moving = document.createElement("span");
  real.className = "sr";
  real.textContent = final;
  moving.setAttribute("aria-hidden", "true");
  el.replaceChildren(real, moving);
  return moving;
}

function scramble(el: HTMLElement, chars = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&") {
  const final = el.textContent || "";
  if (!motionOK() || !final) return;
  const moving = stage(el, final);
  let step = 0;
  const total = 26;
  const paint = () => {
    const fixed = Math.floor((step / total) * final.length);
    moving.textContent = [...final].map((c, i) => (i < fixed || c === " " ? c : chars[Math.floor(Math.random() * chars.length)])).join("");
  };
  paint();
  const timer = setInterval(() => {
    step++;
    paint();
    if (step >= total) { clearInterval(timer); el.textContent = final; }
  }, 38);
}

function typeOut(el: HTMLElement) {
  const final = el.textContent || "";
  if (!motionOK() || !final) return;
  const moving = stage(el, final);
  el.classList.add("typing");
  let n = 0;
  const stride = Math.ceil(final.length / 45); // long texts type in bigger bites, so nothing takes much over a second
  const timer = setInterval(() => {
    n += stride;
    moving.textContent = final.slice(0, n);
    if (n >= final.length) { clearInterval(timer); el.textContent = final; setTimeout(() => el.classList.remove("typing"), 1600); }
  }, 26);
}

function countUp(el: HTMLElement, from: number, to: number) {
  if (!motionOK() || from >= to) return;
  let n = from;
  el.textContent = String(n);
  const timer = setInterval(() => { el.textContent = String(++n); if (n >= to) clearInterval(timer); }, Math.max(60, 700 / (to - from)));
}

const currentCategory = (): string => (nextSlot() ?? slots[slots.length - 1])?.phase.category || "";

// A finished lesson keeps the background, with every character flashing in random colors. It stays for as long as
// the session is logged as done; an unfinished lesson has no background at all, so nothing distracts from reading.
// Lessons opened in this browser. Until the first one, a new learner gets the flashing background on every page;
// each lesson opened for the first time gets it for three seconds, then it fades and leaves the page to the reading.
const OPENED_KEY = "course-tracker-lessons-opened";
function openedLessons(): string[] {
  try { const v = JSON.parse(localStorage.getItem(OPENED_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function markOpened(id: string): boolean {
  const all = openedLessons();
  if (all.includes(id)) return false;
  try { localStorage.setItem(OPENED_KEY, JSON.stringify([...all, id])); } catch { /* storage is off: the welcome simply repeats */ }
  return true;
}
const newcomer = () => doneCount() === 0 && !openedLessons().length;

let partyFor = "";
function lessonBackground(id: string, justFinished = false) {
  const slot = slots.find((s) => s.id === id);
  const first = Boolean(slot?.plan?.lesson) && markOpened(id);
  if (!slot || !isDone(id)) {
    partyFor = "";
    // First visit: three seconds of the flashing background. Later visits: the plain grey one. Either way it fades out.
    // No flag can be caught meanwhile: the first one is never placed sooner than 20 seconds in.
    if (slot) { fxToday(view, doneCount(), slots.length, CAT_HUE[slot.phase.category] ?? 150, null, first); fxFadeOut(3000); }
    else fxStop();
    return;
  }
  fxToday(view, doneCount(), slots.length, CAT_HUE[slot.phase.category] ?? 150, null, true);
  if (justFinished && partyFor !== id) {
    fxBurst();
    const badge = view.querySelector<HTMLElement>("[data-lesson-state]");
    if (badge) { badge.outerHTML = pill("done", "Lesson complete"); }
  }
  partyFor = id;
}
// A bonus lab is read like a lesson: no flags, and the background fades out after three seconds (flashing on the
// first visit, plain grey after that); once every exercise is finished, the flashing background stays for good.
function bonusBackground(id: string, complete: boolean, justFinished = false) {
  const first = markOpened(id);
  const hue = CAT_HUE[currentCategory()] ?? 150;
  fxToday(view, doneCount(), slots.length, hue, null, complete || first);
  if (complete) { if (justFinished) fxBurst(); }
  else fxFadeOut(3000); // the flashing welcome on a first visit, the plain grey background after that
}
let bonusComplete = false;

// Called after anything that may have finished the open lesson: an answer, or the mentor assessing one.
function checkLessonFinished() {
  if (lesson && isDone(lesson.session) && partyFor !== lesson.session) lessonBackground(lesson.session, true);
}

// The code background, with its ripples and hidden flags. On every screen except an unfinished lesson.
// A newcomer, who has not opened a lesson yet, gets the flashing background of a finished lesson instead.
function background() {
  const welcome = newcomer();
  fxToday(view, doneCount(), slots.length, CAT_HUE[currentCategory()] ?? 150, welcome ? null : async () => {
    const { error } = await call("flagFound", {});
    const rank = view.querySelector<HTMLElement>(".rank");
    if (error || !rank) return;
    const hadLab = Boolean(rank.querySelector(".bonusbtn"));
    rank.outerHTML = rankLine();
    view.querySelector(".rank .flags")?.classList.add("found");
    if (!hadLab) view.querySelector(".rank .bonusbtn")?.classList.add("fresh"); // a lab was just unlocked
  }, welcome);
}

// The ticker: any element marked data-ticker="some-key" rolls like a departure board when its text differs from
// what this browser last showed under that key. A text seen for the first time just appears.
const TICK_KEY = "course-tracker-ticks";
function runTickers() {
  let seen: Record<string, string> = {};
  try { seen = JSON.parse(localStorage.getItem(TICK_KEY) || "{}"); } catch { /* storage is off: nothing rolls, nothing breaks */ }
  if (!seen || typeof seen !== "object" || Array.isArray(seen)) seen = {};
  view.querySelectorAll<HTMLElement>("[data-ticker]").forEach((el) => {
    const key = el.dataset.ticker!, text = el.textContent || "";
    if (Object.hasOwn(seen, key) && seen[key] !== text) {
      scramble(el);
      el.closest("[data-pulse]")?.classList.add("unlocked");
    }
    seen[key] = text;
  });
  try { localStorage.setItem(TICK_KEY, JSON.stringify(seen)); } catch { /* see above */ }
}

const SEEN_KEY = "course-tracker-seen";
let typedFor = "";

// Runs after the Today screen is on the page: starts the background and animates whatever changed since last time.
function todayEffects() {
  const next = nextSlot(), done = doneCount();
  view.dataset.cat = currentCategory();
  background();
  let seen: any = null;
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "null"); } catch { /* first visit, or storage is off */ }
  const now = { done, phase: next ? next.phase.n : -1 };
  const title = view.querySelector<HTMLElement>("[data-typed]");
  if (title && next && typedFor !== next.id) { typedFor = next.id; typeOut(title); }
  if (seen) {
    const counter = view.querySelector<HTMLElement>("[data-countup]");
    if (counter && done > seen.done) { countUp(counter, seen.done, done); fxBurst(); view.querySelector(".tile.sessions")?.classList.add("leveled"); }
    const phase = view.querySelector<HTMLElement>("[data-phase-name]");
    if (phase && now.phase !== seen.phase && now.phase >= 0) { scramble(phase); phase.closest(".card")?.classList.add("unlocked"); }
  }
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(now)); } catch { /* nothing to remember, nothing lost */ }
}

// ---------- views ----------

// Every page opens with the same header, always the same height, so switching pages never moves the content:
// a path line (its parts link back up), the title on one line, and a description slot two lines tall. aside is an
// optional item on the right, such as the gaps radar. sub is HTML: callers escape what goes in it.
function pageHead(path: [string, string?][], title: string, sub: string, aside = ""): string {
  const crumbs = path.map(([label, href]) => (href ? `<a href="${esc(href)}">${esc(label)}</a>` : `<span>${esc(label)}</span>`)).join("<i>/</i>");
  return `<header class="pagehead"><div class="ph-main"><p class="ph-path"><span class="ph-root">~</span><i>/</i>${crumbs}</p>
    <h1 title="${esc(title)}">${esc(title)}</h1><div class="ph-sub">${sub}</div></div>${aside ? `<div class="ph-aside">${aside}</div>` : ""}</header>`;
}
const desc = (text: string) => `<p class="muted">${esc(text)}</p>`;

function viewToday(): string {
  const total = slots.length, done = doneCount(), next = nextSlot();
  const rp = realPace();
  const due = dueGaps();
  const tiles = `<div class="tiles">
    <div class="tile sessions"><canvas class="rain" aria-hidden="true"></canvas><small>Sessions</small><b><span data-countup>${done}</span> <span class="muted">/ ${total}</span></b><div class="meter"><span data-w="${(done / total) * 100}"></span></div></div>
    <div class="tile"><small>Pace, sessions a week</small><b data-ticker="pace">${pace().toFixed(1)}</b><small>${rp ? "measured from your log" : "planned; measured after 3 weeks"}</small></div>
    ${streakTile()}
    <div class="tile"><small>Forecast finish</small><b data-ticker="forecast">${esc(forecast(total).split(" (")[0])}</b><small data-ticker="forecast-in">${esc((forecast(total).split("(")[1] || "").replace(")", ""))}</small></div>
    <div class="tile gaps"><small>Knowledge gaps</small><b data-ticker="gaps-open">${openGaps().length}</b><small data-ticker="gaps-due">${due.length ? due.length + " due for review" : "none due"}</small>${radar()}</div>
  </div>`;
  const head = pageHead([["today"]], "Today", rankLine());
  if (!next) return `${head}${tiles}<div class="card focus"><h2>Course complete</h2><p>Every session is logged. Congratulations.</p></div>`;

  const checks: boolean[] = state.progress.tasks[next.id] || [];
  const tasks = next.plan?.tasks?.length
    ? `<ul class="tasks">${next.plan.tasks.map((t: string, i: number) =>
        `<li><label><input type="checkbox" data-task="${i}" data-session="${esc(next.id)}" ${checks[i] ? "checked" : ""}><span>${esc(t)}</span></label></li>`).join("")}</ul>`
    : `<p class="muted">This session has no outline yet. Your mentor prepares it when you start the session.</p>`;
  const lesson = next.plan?.lesson
    ? `<p><a href="#lesson/${esc(next.id)}">Open the lesson</a></p>`
    : `<p class="muted">The lesson is written when you start this session with your mentor.</p>`;

  return `${head}${tiles}${autoCompletedCards()}${reviewCards()}
  <div class="card focus">
    <p class="label">Next session · ${next.index + 1} of ${total}</p>
    <h2 data-typed>${esc(slotTitle(next))}</h2>
    <div class="row"><span class="kind">${esc(KINDS[next.plan?.kind] || "Session")}</span><span class="muted">Phase ${next.phase.n}: <span data-phase-name>${esc(next.phase.name)}</span> · session ${next.k} of ${next.phase.sessions}</span></div>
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
  ${due.length > 3 ? `<p><a href="#gaps">All ${due.length} gaps due for review</a></p>` : ""}`;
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
    return `<article class="card phase ${st === "current" ? "current" : ""}" id="phase-${p.n}" data-cat="${esc(p.category)}" data-pulse>
      <div class="phead"><span class="pnum">PHASE ${p.n}</span><h3>${esc(p.name)}</h3>${pill(st, statusText[st] + (passed ? ", checkpoint passed" : ""), `phase-${p.n}`)}
        <span class="right">sessions ${a} to ${b} · <span data-ticker="phase-done-${p.n}">${phaseDone(p)} of ${p.sessions} done</span> · ${p.sessions * c.sessionHours} h</span></div>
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
  return `${pageHead([["roadmap"]], "Roadmap", desc(`All ${c.phases.length} phases on one track, with the milestones and your forecast finish. The rain gets heavier with every phase you scroll past.`))}
  <div class="card">
    <div class="row"><label for="pace">Planned pace</label><select id="pace" class="auto">${paceOptions}</select>
      <span class="muted" data-ticker="pace-note">${rp ? `Your real pace is ${rp.toFixed(1)} a week, and the forecast uses it.` : "The forecast switches to your real pace after about three weeks of logged sessions."}</span></div>
    <p>Forecast finish: <b data-ticker="forecast-full">${esc(forecast(total))}</b></p>
    <div class="scroll"><div class="track"><div class="pins">${pins}</div><div class="bar">${segs}</div><div class="ticks">${ticks}</div></div></div>
    <ul class="key">${Object.entries(c.categories).map(([k, v]) => `<li data-cat="${esc(k)}"><span class="sw"></span>${esc(v)}</li>`).join("")}</ul>
    <ul class="key">${c.milestones.map((m: any) => `<li><span class="pill">${esc(m.id)}</span>Session ${m.afterSession}: ${esc(m.text)}. <span data-ticker="milestone-${esc(m.id)}">${esc(forecast(m.afterSession))}</span></li>`).join("")}</ul>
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
      return `<li><span class="n">${s.index + 1}</span><span class="kind">${esc(KINDS[s.plan.kind] || "")}</span><span>${title}</span>${pill(st, st === "current" ? "Next" : statusText[st], `slot-${s.id}`)}${s.plan.lesson ? "" : `<span class="muted">lesson not written yet</span>`}</li>`;
    }).join("");
    const rest = mine.length - planned.length;
    return `<div class="card phase" data-cat="${esc(p.category)}">
      <div class="phead"><span class="pnum">PHASE ${p.n}</span><h3>${esc(p.name)}</h3><span class="right" data-ticker="lessons-done-${p.n}">${phaseDone(p)} of ${p.sessions} done</span></div>
      ${rows ? `<ul class="slots">${rows}</ul>` : ""}
      ${rest ? `<p class="muted">${rest} ${rows ? "more " : ""}session${rest === 1 ? "" : "s"} outlined when you get there.</p>` : ""}
    </div>`;
  }).join("");
  const ex = state.lessonExercises;
  const exDone = ex.filter((e: any) => e.status === "done" || e.status === "shown").length;
  const tasks = slots.reduce((n, s) => n + (s.plan?.exercises?.length || 0), 0);
  const exCard = `<a class="card excard" href="#exercises">${icon("pencil")}
    <span class="stack"><h3>Exercises</h3><span class="muted" data-ticker="lessons-exercises">${ex.length ? `${exDone} of ${ex.length} lesson exercises finished` : "No lesson exercises yet"} · ${tasks} build and break task${tasks === 1 ? "" : "s"}</span></span>
    <span class="go">Open ${icon("arrow")}</span></a>`;
  return `${pageHead([["lessons"]], "Lessons", desc("Lessons are written one session ahead. Read them here, not in the course folder: the files there contain the answers."))}<div class="stack">${exCard}${cards}</div>`;
}

let afterRender: (() => void) | null = null;

async function viewLesson(id: string): Promise<string> {
  const slot = slots.find((s) => s.id === id);
  const missing = (why: string) => `${pageHead([["lessons", "#lessons"], [id]], "Lesson", `<p class="muted">${why} <a href="#lessons">Back to lessons</a></p>`)}`;
  if (!slot?.plan?.lesson) return missing("This lesson has not been written yet.");
  const res = await fetch("/api/lesson?session=" + encodeURIComponent(id));
  if (!res.ok) return missing("The lesson file could not be read.");
  const data = await res.json();
  afterRender = () => hydrateLesson(data);
  const how = state.assessor
    ? "Written answers are assessed in a few seconds when you send them."
    : "Written answers are saved when you send them. The claude command was not found on this computer (the Claude desktop app alone does not provide it), so ask your mentor in chat to check them.";
  // The lesson's own first heading is its title, which the page header already shows.
  const body = String(data.markdown).replace(/^\s*# [^\n]*\n/, "");
  const sub = `<p class="row"><span class="muted">Phase ${slot.phase.n}, session ${slot.k} · ${esc(KINDS[slot.plan.kind] || "Session")}</span>${isDone(id) ? pill("done", "Lesson complete") : `<span data-lesson-state></span>`}</p>`;
  return `${pageHead([["lessons", "#lessons"], [`phase-${slot.phase.n}`], [`session-${slot.k}`]], slot.plan.title, sub)}<article class="sheet">
    <p class="muted">Answer the exercises right here. ${how} Your answers and notes are private.</p>
    <div class="prose">${markdown(body)}</div></article>`;
}

function viewExercises(): string {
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
      <td>${esc(KINDS[ex.kind] || ex.kind || "")}</td><td>Phase ${s.phase.n}</td><td>${pill(st, st === "current" ? "In progress" : statusText[st])}</td>
      <td class="mono">${esc(mine.solution || "")}</td><td>${esc(mine.grade || "")}</td><td>${esc(mine.feedback || "")}</td></tr>`);
  }
  const body = rows.length
    ? `<div class="card scroll"><h2>Build and break tasks</h2><table><thead><tr><th>Exercise</th><th>Kind</th><th>Phase</th><th>Status</th><th>Your solution</th><th>Grade</th><th>Feedback</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`
    : `<div class="card"><h2>Build and break tasks</h2><p>None set yet. Each Build and Break session adds its larger tasks here, with your solution and its grade beside it.</p><p class="muted">The <a href="#roadmap">roadmap</a> lists what every phase will ask you to build and break.</p></div>`;
  return `${pageHead([["lessons", "#lessons"], ["exercises"]], "Exercises", desc("Every exercise from your lessons, and the larger build and break tasks with your solutions and grades."))}${lessonTable}${body}`;
}

function viewGaps(): string {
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

function viewHistory(): string {
  const done = slots.filter((s) => isDone(s.id)).map((s) => ({ s, e: state.progress.sessions[s.id] }))
    .sort((a, b) => String(b.e.date).localeCompare(String(a.e.date)) || b.s.index - a.s.index);
  const head = pageHead([["history"]], "History", desc("Every session you logged, newest first, with its hours, quiz score and notes."));
  if (!done.length) return `${head}<div class="card"><p>No sessions logged yet. Complete your first session on the <a href="#today">Today</a> screen and it appears here.</p></div>`;
  const quizzes = done.filter((d) => d.e.quiz);
  const avg = quizzes.length ? Math.round((quizzes.reduce((a, d) => a + d.e.quiz.score / d.e.quiz.total, 0) / quizzes.length) * 100) + "%" : "none yet";
  return `${head}
  <div class="tiles">
    <div class="tile"><small>Sessions logged</small><b data-ticker="history-sessions">${done.length}</b></div>
    <div class="tile"><small>Hours</small><b data-ticker="history-hours">${hoursLogged()}</b></div>
    <div class="tile"><small>Average quiz score</small><b data-ticker="history-quiz">${avg}</b></div>
    ${streakTile()}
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
  return `${pageHead([["portfolio"]], "Portfolio", desc("Tools you built and write-ups you wrote. This list is private; only what you publish yourself is public."))}
  ${items.length
    ? `<div class="card scroll"><table><thead><tr><th>Item</th><th>Type</th><th>Phase</th><th>Where</th><th>Published</th></tr></thead><tbody>${items.map((i: any) =>
        `<tr><td>${esc(i.title)}</td><td>${esc(i.type || "")}</td><td>${esc(i.phase ?? "")}</td><td class="mono">${esc(i.location || "")}</td><td>${i.published ? pill("done", "Published") : pill("pending", "Private")}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="card"><p>Nothing yet. Your first tool and first write-up arrive in Phase 1.</p></div>`}`;
}

// Small line icons, drawn here so the page needs no image files.
const ICONS: Record<string, string> = {
  terminal: `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>`,
  book: `<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4M8 7h7M8 11h5"/>`,
  check: `<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>`,
  pencil: `<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>`,
  bolt: `<path d="M13 2 5 13h6l-1 9 8-11h-6z"/>`,
  flag: `<path d="M5 22V3M5 4h11l-2 4 2 4H5"/>`,
  gauge: `<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-6"/><circle cx="12" cy="17" r="1.2"/>`,
  lock: `<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
  bulb: `<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.8.8-1 1.5-1 2.5H9c0-1-.2-1.7-1-2.5z"/>`,
  note: `<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h5"/>`,
  wrench: `<path d="M14.5 6a4 4 0 0 0 5 5L11 19.5a2.5 2.5 0 0 1-3.5-3.5L16 7.5"/><path d="M14.5 6 18 2.5"/>`,
  target: `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>`,
  share: `<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.9 7.6-3.8M8.2 13.1l7.6 3.8"/>`,
  shield: `<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2.5 2.5L15 10"/>`,
  hand: `<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7s-5-2-6.5-5L3 13.5c-.5-1 .8-2.2 2-1.3z"/>`,
  solo: `<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>`,
  arrow: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
  cards: `<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 7V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-3"/>`,
};
const icon = (name: string) => `<svg class="gi" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

function viewGuide(): string {
  const step = (n: number, ic: string, title: string, items: string[]) =>
    `<li class="step"><div class="shead"><span class="num">${n}</span>${icon(ic)}<h2>${title}</h2></div><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></li>`;
  const row = (ic: string, what: string, check: string, miss: string) =>
    `<tr><td>${icon(ic)}</td><td><b>${what}</b></td><td>${check}</td><td>${miss}</td></tr>`;
  const chip = (ic: string, text: string) => `<li>${icon(ic)}<span>${text}</span></li>`;
  const kind = (ic: string, name: string, what: string, closes: string) =>
    `<div class="kindcard">${icon(ic)}<h3>${name}</h3><p>${what}</p><p class="closes">${closes}</p></div>`;
  const assessor = state.assessor
    ? `${icon("check")}<span>Claude Code was found on this computer, so written answers are assessed right here.</span>`
    : `${icon("hand")}<span>The <code>claude</code> command was not found on this computer, so written answers are saved for your mentor to check in chat. The Claude desktop app alone does not provide it: install Claude Code for the terminal and sign in once.</span>`;

  return `${pageHead([["guide"]], "How it works", desc(`${slots.length} sessions of about ${state.course.sessionHours} hours, with an AI mentor. Every session follows the same three steps.`))}

  <ol class="flow">
    ${step(1, "terminal", "Start", [
      "Run <code>npm start</code> and open <a href=\"#today\">Today</a>.",
      "In Claude Code, say <b>start the next session</b>.",
      "Your mentor writes the lesson and sets the tasks. Lessons are written one session ahead.",
    ])}
    ${step(2, "book", "Study", [
      "Clear any review cards on Today first.",
      "Read the lesson and answer its exercises where they appear.",
      "Ask your mentor anything, at any point.",
      "Code and write-ups go in <code>my/work/</code>. Labs run in your own lab or on a practice platform; paste output to your mentor.",
    ])}
    ${step(3, "check", "Finish", [
      "Tell your mentor you are done, and roughly how long it took.",
      "An Understand session logs itself when every exercise is finished. Today then asks how long it took.",
      "Build, Break and checkpoint sessions are closed by your mentor, after reviewing your work.",
    ])}
  </ol>

  <div class="card"><h2>Answering exercises</h2>
    <div class="scroll"><table class="answers"><thead><tr><th></th><th>Kind</th><th>Checked</th><th>If you miss</th></tr></thead><tbody>
      ${row("pencil", "Written answer", state.assessor ? "Assessed in a few seconds" : "Saved, then assessed by your mentor in chat", "New explanation and a follow-up question. After 3 misses the solution is shown.")}
      ${row("bolt", "One right answer", "At once", "After 2 misses the solution is shown.")}
      ${row("terminal", "Pasted output, lab flags", "At once", "Never shown. You keep trying.")}
    </tbody></table></div>
    <p class="status">${assessor}</p>
    <ul class="chips">
      ${chip("gauge", "You say how sure you are before sending. Certain and wrong is reviewed first; a lucky guess gets reviewed too.")}
      ${chip("lock", "A prediction is locked before you see the real result.")}
      ${chip("bulb", "Hints come one at a time, and are counted.")}
      ${chip("note", "Every section has a private notes box.")}
    </ul></div>

  <div class="card"><h2>What you miss comes back</h2>
    <ol class="timeline" aria-label="Review schedule: after 3, 7, 21 and 60 days, then closed">
      <li class="miss"><b>Miss</b><span>gap opened</span></li><li><b>3</b><span>days</span></li><li><b>7</b><span>days</span></li><li><b>21</b><span>days</span></li><li><b>60</b><span>days</span></li><li class="closed"><b>${icon("check")}</b><span>closed</span></li>
    </ol>
    <p>An exercise you miss twice, or miss while certain, becomes a <a href="#gaps">knowledge gap</a> and returns as a review card on Today. So does a right answer you said was a guess. Pasted output and lab flags never do. Four correct reviews in a row close a gap. A wrong one brings it back the next day.</p></div>

  <div class="card"><h2>Three kinds of session</h2>
    <div class="kinds">
      ${kind("book", "Understand", "Lesson, exercises, one primary source, then explain it back.", "Completes itself")}
      ${kind("wrench", "Build", "Build to a specification yourself. Hints come in small steps.", "Mentor reviews and closes")}
      ${kind("target", "Break and review", "Attack a lab target, write up the flaw and the fix, take a closing quiz.", "Mentor reviews and closes")}
    </div>
    <p class="status">${icon("flag")}<span><b>Checkpoint.</b> The last session of each phase: a practical challenge, a quiz and a mock interview, done without AI help.</span></p></div>

  <div class="card"><h2>Time</h2>
    <p class="status">${icon("clock")}<span>Progress counts sessions, not dates. Log the hours a session really took. Stop wherever you need to; the session stays open. The <a href="#roadmap">Roadmap</a> forecasts your finish from your real pace.</span></p></div>

  <div class="card"><h2>Shared and private</h2>
    <div class="split">
      <div class="half">${icon("share")}<h3><code>course/</code> <code>app/</code></h3><p>The plan, the lessons and this tracker. Shared through Git.</p></div>
      <div class="half private">${icon("lock")}<h3><code>my/</code></h3><p>Your progress, answers, notes and code. Excluded from Git, so sharing the course never shares your work.</p></div>
    </div>
    <p class="status">${icon("book")}<span>Read lessons here, not in the folder. The files in <code>course/lessons/</code> contain the answers.</span></p></div>

  <div class="card"><h2>Extras</h2>
    <ul class="chips">
      ${chip("shield", "<b>Rank.</b> Rises each time you finish a whole phase.")}
      ${chip("bolt", "<b>Streak.</b> Calendar weeks in a row with at least one logged session. A bonus, not a duty.")}
      ${chip("target", "<b>Radar.</b> One dot per open gap. Dots near the centre are due.")}
      ${chip("flag", "<b>Flags.</b> Now and then one appears in the page background. Click it before it fades. Every 20 flags unlock a short <a href=\"#bonus\">bonus lab</a> on your past lessons and open gaps, with a fun fact from security history as the prize.")}
    </ul></div>

  <div class="card"><h2>Rules</h2>
    <ul class="chips wide">
      ${chip("hand", "Try first, ask second. The struggle is where the skill forms.")}
      ${chip("shield", "Attack only your own lab, practice platforms, or targets that gave written permission.")}
      ${chip("solo", "No mentor? Read the lessons, do the exercises, and log sessions with the form at the bottom of Today.")}
    </ul></div>`;
}

// ---------- Markdown, small subset: headings, lists, code, quotes, tables, links, bold, italic ----------

function inline(s: string): string {
  // Code spans are lifted out first, so nothing inside them is read as emphasis or a link.
  const codes: string[] = [];
  const text = esc(s).replace(/`([^`]+)`/g, (_m, c) => `\u0001${codes.push(c) - 1}\u0001`);
  return text
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(>])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\u0001(\d+)\u0001/g, (_m, n) => `<code>${codes[Number(n)]}</code>`);
}

// Split a table row on the pipes that are outside code spans.
function tableCells(row: string): string[] {
  const cells: string[] = [];
  let cell = "", inCode = false;
  for (const ch of row.trim().replace(/^\|/, "").replace(/\|$/, "")) {
    if (ch === "`") inCode = !inCode;
    if (ch === "|" && !inCode) { cells.push(cell.trim()); cell = ""; } else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

const LIST_ITEM = /^\s*([-*]|\d+\.) /;

function markdown(src: string): string {
  const lines = src.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const marker = /^@@exercise:([a-z0-9-]+)@@$/.exec(line);
    if (marker) {
      out.push(`<div class="ex card" id="ex-${marker[1]}" data-ex="${marker[1]}" tabindex="-1" aria-live="polite"></div>`);
      i++;
    } else if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
    } else if (/^#{1,4} /.test(line)) {
      const level = line.indexOf(" ");
      out.push(`<h${level}>${inline(line.slice(level + 1))}</h${level}>`);
      i++;
    } else if (LIST_ITEM.test(line)) {
      const first = /^\s*(\d+)\. /.exec(line);
      const items: string[] = [];
      while (i < lines.length && LIST_ITEM.test(lines[i])) {
        let item = lines[i++].replace(LIST_ITEM, "");
        // An indented line that follows belongs to the same item.
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !LIST_ITEM.test(lines[i])) item += " " + lines[i++].trim();
        items.push(`<li>${inline(item)}</li>`);
      }
      // A numbered list that continues after a code block keeps its numbering.
      out.push(first ? `<ol start="${Number(first[1])}">${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
    } else if (line.startsWith(">")) {
      const quote: string[] = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) quote.push(lines[i].replace(/^> ?/, ""));
      out.push(`<blockquote>${inline(quote.join(" "))}</blockquote>`);
    } else if (line.startsWith("|") && /^\|[\s:|-]+\|$/.test((lines[i + 1] || "").trim())) {
      const head = tableCells(line);
      const rows: string[] = [];
      for (i += 2; i < lines.length && lines[i].startsWith("|"); i++) rows.push(`<tr>${tableCells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
      out.push(`<div class="scroll"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`);
    } else if (!line.trim()) {
      i++;
    } else {
      // Always take the current line, whatever it starts with, so the loop cannot stall on text that only looks like a table or a marker.
      const para: string[] = [lines[i++]];
      for (; i < lines.length && lines[i].trim() && !/^(#{1,4} |```|>|\||@@exercise:|\s*([-*]|\d+\.) )/.test(lines[i]); i++) para.push(lines[i]);
      out.push(`<p>${inline(para.join(" "))}</p>`);
    }
  }
  return out.join("\n");
}

// ---------- interactive exercises ----------

const TYPE_LABEL: Record<string, string> = {
  text: "Written answer", explain: "Explain it back", predict: "Predict, then check", choice: "Choose", number: "Calculate",
  classify: "Classify", order: "Put in order", output: "Paste your output", bug: "Find the bug", flag: "Capture the flag",
};
const VERDICT: Record<string, [string, string]> = {
  correct: ["done", "Correct"], partly: ["warn", "Partly right"], incorrect: ["warn", "Not yet"], pending: ["pending", "Waiting for your mentor"],
};
const EX_STATUS: Record<string, [string, string]> = {
  todo: ["pending", "To do"], doing: ["current", "In progress"], pending: ["warn", "Waiting for mentor"], done: ["done", "Done"], shown: ["warn", "Solution shown"],
};
const AI_KINDS = ["text", "explain", "predict"];
const CONFIDENCE: [string, string][] = [["low", "Guessing"], ["medium", "Fairly sure"], ["high", "Certain"]];

let lesson: { session: string; exercises: Map<string, any> } | null = null;

function confidenceField(v: any): string {
  if (!v.needsConfidence) return "";
  return `<fieldset class="conf"><legend>How sure are you?</legend>${CONFIDENCE.map(([val, lab]) =>
    `<label><input type="radio" name="confidence" value="${val}" required> ${lab}</label>`).join("")}</fieldset>`;
}

function showAnswer(a: any, v: any): string {
  if (typeof a.answer === "string") return esc(a.answer);
  if (v.type === "choice") return esc((a.answer as number[]).map((i) => v.options[i]).join("; "));
  if (v.type === "order") return esc((a.answer as string[]).map((k) => v.items.find((i: any) => i.key === k)?.text).join(" → "));
  if (v.type === "bug") return "Line " + esc(a.answer);
  return esc(Array.isArray(a.answer) ? a.answer.join(", ") : a.answer);
}

function attemptsBlock(v: any): string {
  return v.attempts.map((a: any, n: number) => {
    const [cls, label] = VERDICT[a.verdict] || ["pending", a.verdict];
    const sure = CONFIDENCE.find(([k]) => k === a.confidence)?.[1];
    return `<div class="attempt">
      <div class="row">${pill(cls, label)}<span class="muted">Attempt ${n + 1}${sure ? " · you said: " + esc(sure.toLowerCase()) : ""}</span></div>
      ${a.question && a.question !== v.prompt && AI_KINDS.includes(v.type) && n > 0 ? `<p class="muted">Question: ${esc(a.question)}</p>` : ""}
      <details><summary>Your answer</summary><p class="pre">${showAnswer(a, v)}</p></details>
      ${a.feedback ? `<p class="fb">${esc(a.feedback)}</p>` : ""}
      ${a.reteach ? `<div class="reteach"><p class="label">Another way to see it</p><p>${esc(a.reteach)}</p></div>` : ""}
    </div>`;
  }).join("");
}

function exerciseBody(v: any): string {
  const last = v.attempts.at(-1);
  const sendLabel = AI_KINDS.includes(v.type) ? "Send for assessment" : "Check";
  const followUp = v.isFollowUp ? `<div class="followup"><p class="label">Follow-up question</p><p>${esc(v.question)}</p></div>` : "";
  let fields = "";
  switch (v.type) {
    case "text": case "explain":
      fields = `${followUp}<textarea name="answer" data-draft="${esc(v.id)}" rows="5" placeholder="Write your answer here" required>${esc(v.draft)}</textarea>`;
      break;
    case "predict":
      if (v.prediction == null) {
        return `<form data-form="predict" data-ex="${esc(v.id)}" class="stack">
          <textarea name="prediction" rows="4" placeholder="Write what you expect to happen, before you run it" required></textarea>
          <div class="row"><button type="submit">Lock in my prediction</button><span class="muted">You see the real result after this, and your prediction can no longer be changed.</span><span class="error" role="alert"></span></div>
        </form>`;
      }
      fields = `<div class="locked"><p class="label">Your prediction, locked</p><p class="pre">${esc(v.prediction)}</p></div>
        <div class="reveal"><p class="label">What actually happens</p><pre><code>${esc(v.reveal)}</code></pre></div>
        ${v.isFollowUp ? followUp : `<p><b>${esc(v.question)}</b></p>`}
        <textarea name="answer" data-draft="${esc(v.id)}" rows="5" placeholder="Write your answer here" required>${esc(v.draft)}</textarea>`;
      break;
    case "choice":
      fields = `<div class="options">${v.options.map((o: string, i: number) =>
        `<label><input type="${v.multiple ? "checkbox" : "radio"}" name="pick" value="${i}"> <span>${esc(o)}</span></label>`).join("")}</div>
        ${v.multiple ? `<p class="muted">More than one can be right.</p>` : ""}`;
      break;
    case "number":
      fields = `<div class="row"><input type="number" name="answer" step="any" required class="short" aria-label="Your answer"><span>${esc(v.unit)}</span></div>`;
      break;
    case "classify": {
      const wrong: number[] = last?.wrong || [];
      const prev: string[] = Array.isArray(last?.answer) ? last.answer : [];
      fields = `<div class="classify">${v.items.map((t: string, i: number) =>
        `<div class="citem ${wrong.includes(i) ? "wrong" : ""}"><span>${esc(t)}</span>
          <select data-item="${i}" required aria-label="Category for item ${i + 1}"><option value="">Choose…</option>${v.categories.map((c: string) =>
            `<option ${prev[i] === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>`).join("")}</div>`;
      break;
    }
    case "order":
      fields = `<ol class="order">${v.items.map((i: any) =>
        `<li data-key="${esc(i.key)}"><span>${esc(i.text)}</span><span class="moves"><button type="button" class="quiet" data-move="up" aria-label="Move up">↑</button><button type="button" class="quiet" data-move="down" aria-label="Move down">↓</button></span></li>`).join("")}</ol>`;
      break;
    case "output":
      fields = `<textarea name="answer" data-draft="${esc(v.id)}" rows="6" class="mono" placeholder="Paste the output from your terminal" required>${esc(v.draft)}</textarea>`;
      break;
    case "bug":
      fields = `<div class="code">${String(v.code).split("\n").map((line: string, i: number) =>
        `<label class="line"><input type="radio" name="line" value="${i + 1}" required><span class="ln">${i + 1}</span><code>${esc(line) || " "}</code></label>`).join("")}</div>
        <p class="muted">Select the line where the flaw is.</p>`;
      break;
    case "flag":
      fields = `<input type="text" name="answer" class="mono" placeholder="flag{...}" autocomplete="off" required aria-label="Flag">`;
      break;
  }
  return `<form data-form="answer" data-ex="${esc(v.id)}" data-type="${esc(v.type)}" class="stack">${fields}${confidenceField(v)}
    <div class="row"><button type="submit">${sendLabel}</button><span class="error" role="alert"></span></div></form>`;
}

function renderExercise(v: any): string {
  const [cls, label] = EX_STATUS[v.status] || EX_STATUS.todo;
  const closed = v.status === "done" || v.status === "shown";
  const hintsLeft = v.hintCount - v.hints.length;
  const hints = v.hints.length || hintsLeft
    ? `<div class="hints">${v.hints.map((h: string, i: number) => `<p><span class="label">Hint ${i + 1}</span> <span class="hinttext">${esc(h)}</span></p>`).join("")}
        ${hintsLeft && !closed ? `<button type="button" class="quiet" data-hint="${esc(v.id)}">Show a hint (${hintsLeft} left)</button>` : ""}</div>` : "";
  let solution = "";
  if (v.solution) {
    const s = v.solution;
    const ans = Array.isArray(s.answer) ? `<ul>${s.answer.map((a: string) => `<li>${esc(a)}</li>`).join("")}</ul>` : s.answer ? `<p>${esc(s.answer)}</p>` : "";
    solution = `<div class="solution">
      ${ans ? `<p class="label">Answer</p>${ans}` : ""}
      ${s.rubric?.length ? `<p class="label">A complete answer covers</p><ul>${s.rubric.map((r: string) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
      ${s.explanation ? `<p class="label">Why</p><p>${esc(s.explanation)}</p>` : ""}</div>`;
  }
  return `<div class="exhead"><span class="label">Exercise · ${esc(TYPE_LABEL[v.type] || v.type)}</span>${pill(cls, label)}</div>
    <h3>${esc(v.title)}</h3>
    <div class="exprompt">${markdown(v.prompt || "")}</div>
    ${attemptsBlock(v)}
    ${v.status === "shown" ? `<p class="muted">The solution is shown below. This topic comes back as a review card in a few days.</p>` : ""}
    ${closed ? solution : exerciseBody(v)}
    ${hints}`;
}

// focus: after the learner acted, move focus to the exercise so keyboard and screen-reader users land on the result.
function paintExercise(v: any, focus = false, what: "answer" | "hint" = "answer") {
  lesson?.exercises.set(v.id, v);
  const box = document.getElementById("ex-" + v.id);
  if (!box) return;
  box.innerHTML = renderExercise(v);
  if (!focus) return;
  box.focus({ preventScroll: true });
  if (what === "hint") { const hint = [...box.querySelectorAll<HTMLElement>(".hinttext")].at(-1); if (hint) typeOut(hint); return; } // typed, not scrambled: a long hint must stay readable
  // The new result arrives the way generated text should: the verdict rolls in and the feedback types itself.
  const latest = [...box.querySelectorAll<HTMLElement>(".attempt")].at(-1);
  const rolled = [box.querySelector<HTMLElement>(".exhead .pill"), latest?.querySelector<HTMLElement>(".pill")];
  rolled.forEach((el) => el && scramble(el));
  const fb = latest?.querySelector<HTMLElement>(".fb");
  if (fb) typeOut(fb);
  // A short colored pulse says how the answer went before the text is read.
  const verdict = v.attempts.at(-1)?.verdict;
  box.classList.remove("flash-ok", "flash-miss");
  void box.offsetWidth; // lets the same animation play again
  if (verdict === "correct") box.classList.add("flash-ok");
  else if (verdict === "partly" || verdict === "incorrect") box.classList.add("flash-miss");
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

// Fill the exercise placeholders and add a private notes box at the end of every section.
function hydrateLesson(data: any) {
  lesson = { session: data.session, exercises: new Map(data.exercises.map((e: any) => [e.id, e])) };
  for (const v of data.exercises) paintExercise(v);
  const prose = view.querySelector(".prose");
  if (!prose) return;
  const heads = [...prose.querySelectorAll("h2")];
  const used = new Set<string>();
  heads.forEach((h, i) => {
    // Each section needs its own key: headings can repeat, or contain no plain letters at all.
    let key = slug(h.textContent || "") || `section-${i + 1}`;
    for (let n = 2; used.has(key); n++) key = `${key.replace(/-\d+$/, "")}-${n}`;
    used.add(key);
    const box = document.createElement("details");
    box.className = "notes";
    if (data.notes[key]) box.open = true;
    box.innerHTML = `<summary>My notes on this section</summary><textarea data-note="${esc(key)}" rows="4" placeholder="Private. Your own reasoning, questions, things to remember.">${esc(data.notes[key] || "")}</textarea><span class="saved muted"></span>`;
    prose.insertBefore(box, heads[i + 1] || null);
  });
}

const timers = new Map<string, number>();
function debounce(key: string, fn: () => void) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(fn, 700) as unknown as number);
}

async function call(action: string, body: object): Promise<{ data: any; error: string | null }> {
  try {
    const res = await fetch("/api/" + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) return { data: null, error: data.error || "That did not work" };
    if (data.progress) state.progress = data.progress;
    return { data, error: null };
  } catch {
    return { data: null, error: "The tracker server did not answer. Is it still running?" };
  }
}

function collect(form: HTMLFormElement, type: string): unknown {
  const fd = new FormData(form);
  switch (type) {
    case "number": return fd.get("answer") === "" ? null : Number(fd.get("answer"));
    case "choice": return fd.getAll("pick").map(Number);
    case "classify": return [...form.querySelectorAll<HTMLSelectElement>("select[data-item]")].map((s) => s.value);
    case "order": return [...form.querySelectorAll<HTMLElement>("li[data-key]")].map((li) => li.dataset.key);
    case "bug": return fd.get("line") ? Number(fd.get("line")) : null;
    default: return String(fd.get("answer") ?? "");
  }
}

// Handles the forms added by the exercise system. Returns true when it took the event.
async function exerciseSubmit(form: HTMLFormElement): Promise<boolean> {
  const kind = form.dataset.form;
  if (!["answer", "predict", "review", "hours"].includes(kind || "")) return false;
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  const errorBox = form.querySelector<HTMLElement>(".error")!;
  const fd = new FormData(form);
  const original = button.textContent;
  clearTimeout(timers.get("d" + form.dataset.ex)); // a draft save still waiting must not land after the answer
  button.disabled = true;
  errorBox.textContent = "";
  let out: { data: any; error: string | null };
  if (kind === "predict") {
    out = await call("answer", { exercise: form.dataset.ex, prediction: String(fd.get("prediction") ?? "") });
  } else if (kind === "answer") {
    if (AI_KINDS.includes(form.dataset.type || "")) button.textContent = "Assessing… this can take a few seconds";
    out = await call("answer", { exercise: form.dataset.ex, answer: collect(form, form.dataset.type || ""), confidence: fd.get("confidence") });
  } else if (kind === "review") {
    button.textContent = "Assessing…";
    out = await call("review", { gap: form.dataset.review, answer: String(fd.get("answer") ?? "") });
    if (out.data) return reviewResult(form, out.data), true;
    button.textContent = original;
  } else {
    out = await call("hours", { session: form.dataset.session, hours: Number(fd.get("hours")) });
    if (!out.error) { await render(); return true; }
  }
  if (out.error) {
    errorBox.textContent = out.error;
    button.disabled = false;
    button.textContent = original;
  } else if (out.data.exercise) {
    paintExercise(out.data.exercise, true);
    checkLessonFinished();
    checkBonusFinished();
  }
  return true;
}

function reviewResult(form: HTMLFormElement, data: any) {
  const card = form.closest(".review") as HTMLElement;
  if (data.unavailable) {
    form.querySelector<HTMLElement>(".error")!.textContent = "This could not be assessed here. Use “Check it myself”, or ask your mentor.";
    const b = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
    b.disabled = false; b.textContent = "Send for assessment";
    return;
  }
  const good = data.verdict === "correct";
  const blip = view.querySelector(`[data-blip="${CSS.escape(form.dataset.review || "")}"]`);
  blip?.classList.remove("due");
  if (data.resolved) blip?.classList.add("gone");
  const at = card.getBoundingClientRect();
  fxRipple(at.left + at.width / 2, at.top + at.height / 2, good ? 150 : 35);
  card.innerHTML = `<div class="row">${pill(good ? "done" : "warn", good ? "You have it" : "Not yet")}<span class="muted">${data.resolved ? "Right four times in a row. This gap is closed." : "Next review: " + esc(data.nextReview)}</span></div>${data.feedback ? `<p class="fb">${esc(data.feedback)}</p>` : ""}`;
  card.querySelectorAll<HTMLElement>(".pill, .row .muted").forEach((el) => scramble(el));
  const fb = card.querySelector<HTMLElement>(".fb");
  if (fb) typeOut(fb);
}

function reviewCards(): string {
  const due = dueGaps().sort((a: any, b: any) => Number(Boolean(b.priority)) - Number(Boolean(a.priority))).slice(0, 3);
  if (!due.length) return "";
  return `<div class="card"><h2>Quick review</h2><p class="muted">These topics were shaky earlier. Explain each one from memory before you start something new.</p>
    ${due.map((g: any) => `<div class="review">
      <p><b>${esc(g.topic)}</b> ${g.priority ? pill("warn", "You were certain, and it was wrong") : ""}</p>
      <form data-form="review" data-review="${esc(g.id)}" class="stack">
        <textarea name="answer" rows="3" placeholder="Explain it in your own words" required aria-label="Your explanation of ${esc(g.topic)}"></textarea>
        <div class="reference" aria-live="polite"></div>
        <div class="row"><button type="submit">Send for assessment</button>
          <button type="button" class="quiet" data-reveal="${esc(g.id)}">Check it myself</button>
          <span class="error" role="alert"></span></div>
      </form></div>`).join("")}</div>`;
}

// Self-grading: the learner writes first, then sees the reference, then says how it went.
async function revealReference(button: HTMLElement) {
  const form = button.closest("form") as HTMLFormElement;
  const errorBox = form.querySelector<HTMLElement>(".error")!;
  if (!form.querySelector<HTMLTextAreaElement>("textarea")!.value.trim()) { errorBox.textContent = "Write your explanation first, then compare."; return; }
  errorBox.textContent = "";
  const { data, error } = await call("review", { gap: button.dataset.reveal, reveal: true });
  if (error) { errorBox.textContent = error; return; }
  const r = data.reference;
  form.querySelector<HTMLElement>(".reference")!.innerHTML = `<div class="solution">
    ${r.points.length ? `<p class="label">A complete answer covers</p><ul>${r.points.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${r.explanation ? `<p class="label">Reference</p><p>${esc(r.explanation)}</p>` : ""}
    ${r.points.length || r.explanation ? "" : `<p class="muted">No reference is stored for this gap. Judge it against your notes or the lesson.</p>`}</div>
    <div class="row"><span class="muted">Compared with this, how was your explanation?</span>
      <button type="button" class="quiet" data-selfgrade="good" data-review="${esc(button.dataset.reveal)}">I had it</button>
      <button type="button" class="quiet" data-selfgrade="again" data-review="${esc(button.dataset.reveal)}">Still shaky</button></div>`;
  button.remove();
}

function autoCompletedCards(): string {
  return slots.filter((s) => state.progress.sessions[s.id]?.auto).map((s) => `<div class="card">
    <h2>Session ${s.index + 1} is complete</h2>
    <p>Every exercise in “${esc(slotTitle(s))}” is done, so the session was logged for you. How long did it really take?</p>
    <form data-form="hours" data-session="${esc(s.id)}" class="row">
      <label class="field">Hours<input type="number" name="hours" value="${esc(state.progress.sessions[s.id].hours)}" min="0.25" max="24" step="0.25" required class="short"></label>
      <button type="submit">Save hours</button><span class="error" role="alert"></span>
    </form></div>`).join("");
}

view.addEventListener("input", (ev) => {
  const t = ev.target as HTMLTextAreaElement;
  if (t.dataset.draft) debounce("d" + t.dataset.draft, () => call("draft", { exercise: t.dataset.draft, text: t.value }));
  if (t.dataset.note && lesson) {
    const session = lesson.session;
    debounce("n" + t.dataset.note, async () => {
      const { error } = await call("note", { session, section: t.dataset.note, text: t.value });
      const mark = t.parentElement?.querySelector(".saved");
      if (mark) mark.textContent = error ? error : "Saved";
    });
  }
});

view.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-hint],[data-move],[data-selfgrade],[data-reveal],[data-bonus-make]");
  if (!t) return;
  if (t.dataset.bonusMake != null) {
    await buildBonus(t as HTMLButtonElement);
  } else if (t.dataset.reveal) {
    await revealReference(t);
  } else if (t.dataset.hint) {
    (t as HTMLButtonElement).disabled = true;
    const { data } = await call("hint", { exercise: t.dataset.hint });
    if (data?.exercise) paintExercise(data.exercise, true, "hint");
  } else if (t.dataset.move) {
    const li = t.closest("li")!;
    if (t.dataset.move === "up" && li.previousElementSibling) li.parentElement!.insertBefore(li, li.previousElementSibling);
    if (t.dataset.move === "down" && li.nextElementSibling) li.parentElement!.insertBefore(li.nextElementSibling, li);
    t.focus();
  } else if (t.dataset.selfgrade) {
    const form = t.closest("form") as HTMLFormElement;
    form.querySelectorAll<HTMLButtonElement>("[data-selfgrade]").forEach((b) => (b.disabled = true)); // one click, one review
    const { data, error } = await call("review", { gap: t.dataset.review, self: t.dataset.selfgrade });
    if (data) reviewResult(form, data);
    else form.querySelector<HTMLElement>(".error")!.textContent = error || "";
  }
});

// ---------- routing and events ----------

const views: Record<string, () => string> = {
  today: viewToday, roadmap: viewRoadmap, lessons: viewLessons, exercises: viewExercises,
  gaps: viewGaps, history: viewHistory, portfolio: viewPortfolio, guide: viewGuide, bonus: viewBonus,
};

let renders = 0;
let shownSection = "";

// Where you were in each lesson, so that coming back to it lands on the same spot. Kept in this browser only.
const SCROLL_KEY = "course-tracker-scroll";
let readingLesson: string | null = null; // the lesson on screen, once it has been scrolled into place
let scrollSave = 0;
function lessonScroll(): Record<string, number> {
  try { const v = JSON.parse(localStorage.getItem(SCROLL_KEY) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
window.addEventListener("scroll", () => {
  if (!readingLesson) return;
  clearTimeout(scrollSave);
  const id = readingLesson, y = Math.round(scrollY);
  scrollSave = setTimeout(() => {
    if (readingLesson !== id) return; // the page changed meanwhile; that scroll belonged to something else
    const all = lessonScroll();
    all[id] = y;
    try { localStorage.setItem(SCROLL_KEY, JSON.stringify(all)); } catch { /* storage is off: lessons simply open at the top */ }
  }, 200);
}, { passive: true });

async function render() {
  const turn = ++renders;
  readingLesson = null; // from here on, scrolling is the page being rebuilt, not the learner reading
  const hash = location.hash.slice(1) || "today";
  const [name, arg] = hash.split("/");
  const section = name === "lesson" ? "lessons" : Object.hasOwn(views, name) ? name : "today";
  const navSection = section === "exercises" ? "lessons" : section === "bonus" ? "today" : section; // Exercises lives on Lessons, bonus labs on Today
  document.querySelectorAll("nav a").forEach((a) => {
    const on = a.getAttribute("href") === "#" + navSection;
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  afterRender = null;
  lesson = null;
  const html = name === "lesson" ? await viewLesson(arg || "") : name === "bonus" && arg ? await viewBonusLab(arg) : views[section]();
  if (turn !== renders) return; // a newer navigation started while this lesson was loading
  view.innerHTML = html;
  applyGeometry();
  if (name === "lesson") { delete view.dataset.cat; lessonBackground(arg || ""); }
  else if (name === "bonus" && arg) { partyFor = ""; fxPageRain(null); bonusBackground(arg, bonusComplete); }
  else {
    partyFor = "";
    view.dataset.cat = currentCategory(); // every page wears the color of the phase you are in
    if (section === "today") todayEffects(); else background();
    if (section === "roadmap") roadmapRain(); else fxPageRain(null);
    const heading = view.querySelector<HTMLElement>("h1");
    if (heading && shownSection !== section) typeOut(heading);
    runTickers();
  }
  const cameFrom = shownSection;
  shownSection = name === "lesson" || (name === "bonus" && arg) ? "lesson" : section; // a bonus lab reads like a lesson
  // Opening a lesson tucks the menu away; leaving it brings back whatever the learner chose last.
  if (shownSection === "lesson" && cameFrom !== "lesson") setNav(true, false);
  else if (shownSection !== "lesson" && cameFrom === "lesson") setNav(navPref(), false);
  if (afterRender) (afterRender as () => void)();
  placeNav();
  if (name === "lesson" && lesson) {
    const y = lessonScroll()[arg];
    if (typeof y === "number" && y > 0) scrollTo(0, y);
    readingLesson = arg;
  } else if (cameFrom === "lesson") scrollTo(0, 0); // a page opened from deep inside a lesson starts at its top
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
  if (await exerciseSubmit(form)) return;
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const errorBox = form.querySelector(".error") as HTMLElement;
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  if (button?.disabled) return;
  if (button) button.disabled = true; // a double click must not add two entries
  let err: string | null = null;
  if (form.dataset.form === "session") {
    err = await post("session", {
      session: form.dataset.session, date: data.date, hours: Number(data.hours), notes: data.notes,
      quizScore: data.quizScore === "" ? null : Number(data.quizScore), quizTotal: data.quizTotal === "" ? null : Number(data.quizTotal),
    });
  } else if (form.dataset.form === "gapAdd") {
    err = await post("gapAdd", { topic: data.topic, notes: data.notes });
  }
  if (button) button.disabled = false;
  if (err) errorBox.textContent = err;
  else { await render(); view.focus(); }
});

view.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-gap-toggle],[data-reopen],[data-jump]");
  if (!t) return;
  if (t.dataset.jump) {
    ev.preventDefault();
    document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: "smooth" });
    return;
  }
  if ((t as HTMLButtonElement).disabled) return;
  if (t.dataset.reopen && !confirm("Remove this session from your log? Its notes and quiz score are deleted. Your exercise answers stay.")) return;
  (t as HTMLButtonElement).disabled = true;
  if (t.dataset.gapToggle) await post("gapResolve", { id: t.dataset.gapToggle, resolved: t.dataset.resolved === "1" });
  if (t.dataset.reopen) await post("reopen", { session: t.dataset.reopen });
  await render();
});

// The menu is a rail of icons beside the page; the chevron folds it away. The learner's choice is kept in this browser.
const NAV_KEY = "course-tracker-nav-min";
const nav = document.querySelector<HTMLElement>("nav")!;
const navToggle = document.querySelector<HTMLButtonElement>(".navtoggle")!;
const narrow = matchMedia("(max-width: 760px)");

// The rail starts level with the page's content: the first block under the page header.
// While the page scrolls it stays in view, never closer than 24px to the top of the window.
function placeNav() {
  if (narrow.matches) { nav.style.top = ""; return; }
  const start = view.querySelector(".pagehead")?.nextElementSibling ?? view;
  nav.style.top = Math.max(24, Math.round(start.getBoundingClientRect().top)) + "px";
}
let navFrame = 0;
const queueNav = () => { cancelAnimationFrame(navFrame); navFrame = requestAnimationFrame(placeNav); };
window.addEventListener("scroll", queueNav, { passive: true });
window.addEventListener("resize", queueNav);
narrow.addEventListener("change", queueNav);
function navPref(): boolean {
  try { return localStorage.getItem(NAV_KEY) === "1"; } catch { return false; }
}
function setNav(min: boolean, remember: boolean) {
  document.body.classList.toggle("navmin", min);
  navToggle.setAttribute("aria-expanded", String(!min));
  navToggle.setAttribute("aria-label", min ? "Show menu" : "Hide menu");
  navToggle.querySelector("[data-toggle-tip]")!.textContent = min ? "show menu" : "hide menu";
  if (remember) try { localStorage.setItem(NAV_KEY, min ? "1" : "0"); } catch { /* storage is off: the menu just starts open */ }
}
navToggle.addEventListener("click", () => setNav(!document.body.classList.contains("navmin"), true));
setNav(navPref(), false);

// On the Roadmap the page rains like the Sessions tile, a little harder for every phase scrolled past:
// a phase counts once its top has crossed the middle of the window.
function roadmapRain() {
  const phases = [...view.querySelectorAll<HTMLElement>("article.phase")];
  if (!phases.length) return;
  // The last phase may never reach the middle of the window, so the end of the page counts as all of them passed.
  const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const passed = atEnd ? phases.length : phases.filter((p) => p.getBoundingClientRect().top < innerHeight / 2).length;
  fxPageRain(passed / phases.length);
}
window.addEventListener("scroll", () => { if (shownSection === "roadmap") roadmapRain(); }, { passive: true });

// Reload from disk on every navigation, so changes your mentor wrote to the files show up at once.
window.addEventListener("hashchange", async () => { await load(); await render(); });
// True while the learner has typed something that a re-render would throw away.
function typing(): boolean {
  return [...view.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea, input[type=text], input[type=number], input[type=date]")]
    .some((el) => el === document.activeElement || el.value !== el.defaultValue);
}

document.addEventListener("visibilitychange", async () => {
  if (document.hidden) return;
  const current = lesson;
  if (!current) {
    if (typing()) return; // refresh on the next navigation instead
    await load();
    if (!lesson && !typing()) await render();
    return;
  }
  // Inside a lesson, leave what is being typed alone; only refresh answers the mentor has assessed meanwhile.
  await load();
  const bonus = current.session.startsWith("bonus-");
  const res = await fetch(bonus ? "/api/bonus?id=" + encodeURIComponent(current.session) : "/api/lesson?session=" + encodeURIComponent(current.session));
  if (!res.ok || lesson !== current) return;
  for (const v of (await res.json()).exercises) {
    if (current.exercises.get(v.id)?.status === "pending" && v.status !== "pending") paintExercise(v);
  }
  checkLessonFinished();
  checkBonusFinished();
});

load().then(render).catch((e) => { view.innerHTML = `<p class="error">${esc(e.message)}. Is the server still running?</p>`; });
