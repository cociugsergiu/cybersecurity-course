// The page's copy of the course and progress, and everything worked out from it. Plain data: nothing here touches the
// page. What the page does when new data arrives (the chat, the notices, the menu) listens with onLoad (see main.ts).
import { get, onProgress, useCourse } from "./api.js";
import { useDrawer } from "./browser-store.js";

export type State = { courseId: string | null; course: any; progress: any; today: string; lessonExercises: any[]; reviewBriefs?: Record<string, any>; bonus: any; app: any; serverCode?: string; diskCode?: string };
export type Slot = { id: string; phase: any; k: number; index: number; plan: any | null };

export let state: State;
export let slots: Slot[] = [];
export let courseId: string | null = null;

// A reply that carries progress updates the page's copy.
onProgress((progress) => { if (state) state.progress = progress; });

const loaded: ((s: State) => void)[] = [];
/** Runs after every load, once the data is ready. */
export const onLoad = (fn: (s: State) => void) => { loaded.push(fn); };
/** A server started before its code was last changed sends old-shaped data (or no fingerprint at all). */
export const staleServer = () => Boolean(state?.course) && (!state.serverCode || state.serverCode !== state.diskCode);

export async function load() {
  const fresh = await get("state");
  if (!fresh) throw new Error("Could not load the course data");
  state = fresh;
  courseId = state.courseId;
  useCourse(courseId);
  useDrawer(courseId);
  normalize();
  for (const fn of loaded) fn(state);
}

function normalize() {
  if (!state.course) { slots = []; return; } // nothing to study yet: only the screens that make a course work
  // Old-shaped data from a server that needs a restart: fill the gaps so nothing breaks (staleServer() says so).
  const flags = Number(state.progress?.flagsFound) || 0;
  state.bonus ??= { perLab: 20, unlocked: Math.floor(flags / 20), labs: [], generating: false, missing: true };
  // course.json is shared between learners, so nothing from it is trusted as markup. Numbers are forced to numbers here;
  // every text field goes through esc() where it is used.
  state.course.sessionHours = Number(state.course.sessionHours) || 2.5;
  for (const m of state.course.milestones) m.afterSession = Number(m.afterSession) || 0;
  slots = [];
  const kinds = Object.keys(state.course.categories);
  for (const phase of state.course.phases) {
    phase.n = Number(phase.n) || 0;
    phase.cat = Math.max(0, kinds.indexOf(phase.category)) % 6 + 1; // which of the style's six colors it wears
    phase.sessions = Math.max(0, Math.floor(Number(phase.sessions) || 0));
    for (let k = 1; k <= phase.sessions; k++) {
      const id = `${phase.id}-s${k}`;
      slots.push({ id, phase, k, index: slots.length, plan: (phase.plan || []).find((p: any) => p.id === id) || null });
    }
  }
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const isDone = (id: string) => Boolean(state.progress.sessions[id]);
export const doneCount = () => slots.filter((s) => isDone(s.id)).length;
export const nextSlot = () => slots.find((s) => !isDone(s.id)) || null;
export const hoursLogged = () => Object.values(state.progress.sessions).reduce((a: number, s: any) => a + (s.hours || 0), 0);
export const phaseDone = (p: any) => slots.filter((s) => s.phase === p && isDone(s.id)).length;

export function phaseStatus(p: any): "done" | "current" | "pending" {
  const d = phaseDone(p);
  if (d >= p.sessions) return "done";
  const next = nextSlot();
  return d > 0 || (next && next.phase === p) ? "current" : "pending";
}

export function daysBetween(a: string, b: string): number {
  return (new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000;
}

// Real pace needs some history before it means anything.
export function realPace(): number | null {
  const days = daysBetween(state.progress.startDate, state.today);
  const done = doneCount();
  return done >= 6 && days >= 21 ? done / (days / 7) : null;
}
export const pace = () => realPace() ?? state.progress.plannedPace;

export function forecast(sessionsFromStart: number): string {
  const left = sessionsFromStart - doneCount();
  if (left <= 0) return "reached";
  const weeks = left / pace();
  const d = new Date(new Date(state.today + "T00:00:00").getTime() + weeks * 7 * 86400000);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()} (in about ${Math.round(weeks)} weeks)`;
}

export const openGaps = () => state.progress.gaps.filter((g: any) => !g.resolved);
export const dueGaps = () => openGaps().filter((g: any) => !g.reviewDue || g.reviewDue <= state.today);

export function slotTitle(s: Slot): string {
  return s.plan ? s.plan.title : `Session ${s.k} of ${s.phase.sessions}`;
}

// Weeks in a row with at least one logged session. A week still open keeps the streak alive.
export function streak(): { weeks: number; safe: boolean } {
  const week = (d: string) => Math.floor((Date.parse(d + "T00:00:00Z") / 86400000 + 3) / 7); // calendar weeks, Monday to Sunday, in any time zone
  const active = new Set(Object.values(state.progress.sessions).map((s: any) => week(String(s.date))));
  const now = week(state.today);
  const safe = active.has(now);
  let w = safe ? now : now - 1, weeks = 0;
  while (active.has(w)) { weeks++; w--; }
  return { weeks, safe };
}

/** The color number of the phase the learner is in. */
export const currentCategory = (): number => (nextSlot() ?? slots[slots.length - 1])?.phase.cat ?? 1;

export const aiReady = () => Boolean(state.app?.ai.ready);
