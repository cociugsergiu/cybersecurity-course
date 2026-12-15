// The daily warm-up: a few exercises from earlier lessons, asked again for five minutes of recall. Most have an instant
// check; written ones (config.warmup.written) are checked by the learner against the model points. No AI, no cost. A right answer to an exercise whose gap is due counts as its review.
// What the learner did is kept in progress.warmup: { today: { date, ids, answered }, seen: { id: date }, days: [date], best }.
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { locked } from "../storage/files.ts";
import { loadAnswers, loadProgress, saveProgress, type Space } from "../storage/space.ts";
import type { Answers, Attempt, ExState, Json, WarmupDay, WarmupLog } from "../types.ts";
import { bonusLessons, loadCourse, loadLessons, stateOf } from "./course.ts";
import { addDays, localDay, today, weekOf } from "./dates.ts";
import { check, CHECKED_TYPES, cleanAnswer, emptyState, finished, publicView, status, type Exercise } from "./exercises.ts";
import { advanceReview } from "./progress.ts";

const WRITTEN = ["text", "explain", "speak"];

const blank = (): WarmupLog => ({ today: null, seen: {}, days: [], best: 0 });
const daysBefore = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Days with a finished warm-up in a row, ending today or yesterday. One missed day in each calendar week (Monday to
 * Sunday) is forgiven, so a busy day or a time zone change does not break it; the missed day itself does not count.
 */
export function warmupStreak(days: string[], now = today()): number {
  const set = new Set(days), forgiven = new Set<string>();
  let d = set.has(now) ? now : addDays(now, -1), n = 0;
  for (;;) {
    if (set.has(d)) { n++; d = addDays(d, -1); continue; }
    const prev = addDays(d, -1);
    if (n > 0 && config.warmup.graceDaysPerWeek > 0 && !forgiven.has(weekOf(d)) && set.has(prev)) { forgiven.add(weekOf(d)); d = prev; continue; }
    return n;
  }
}

/** What is worth asking again: finished, instantly checked exercises not seen lately. Missed ones first, then the oldest. */
export function pickWarmup(pool: { ex: Exercise; st: ExState }[], seen: Record<string, string>, now = today()): string[] {
  const rested = pool.filter(({ ex }) => !seen[ex.id] || daysBefore(seen[ex.id], now) >= config.warmup.restDays);
  const weight = ({ st }: { st: ExState }) => (st.revealed ? 2 : st.attempts.length > 1 ? 1 : 0);
  const when = (id: string, st: ExState) => { const at = st.attempts.at(-1)?.at; return seen[id] ?? (at ? localDay(at) : ""); };
  return rested.sort((a, b) => weight(b) - weight(a) || when(a.ex.id, a.st).localeCompare(when(b.ex.id, b.st)) || a.ex.id.localeCompare(b.ex.id))
    .slice(0, config.warmup.size).map(({ ex }) => ex.id);
}

async function exercises(s: Space): Promise<Map<string, Exercise>> {
  const course = await loadCourse(s);
  return new Map([...(await loadLessons(s, course)), ...(await bonusLessons(s))].flatMap((l) => l.exercises).map((e) => [e.id, e]));
}

/** How a warm-up exercise looks: fresh, without its lesson attempts, and with the answer once it was tried today.
 *  A written one carries its model points only after the learner wrote something. */
function shown(ex: Exercise, answered: Attempt | undefined): Json {
  if (WRITTEN.includes(ex.type)) {
    const reference = { points: ex.rubric ?? [], explanation: ex.explanation ?? "", say: "say" in ex ? ex.say ?? [] : [] };
    return { id: ex.id, type: ex.type, title: ex.title ?? "Exercise", prompt: ex.prompt, selfCheck: true, ...(answered ? { text: answered.answer, verdict: answered.verdict, reference } : {}) };
  }
  const st = { ...emptyState(), attempts: answered ? [answered] : [], revealed: Boolean(answered) };
  return { ...publicView(ex, st), needsConfidence: false, hintCount: 0, hints: [], canDispute: false, disputes: [], formKind: "warmup" };
}
const settled = (a: Attempt | undefined) => a != null && a.verdict !== "self";

/**
 * Today's set. Once something in it was answered it is kept in progress.json, so it stays the same all day. Until then
 * it is worked out from the files each time, and the same files give the same set: looking at it writes nothing.
 */
function todaysSet(w: WarmupLog, all: Map<string, Exercise>, answers: Answers): WarmupDay {
  if (w.today?.date === today() && w.today.ids.every((id) => all.has(id))) return w.today;
  const pool = (types: readonly string[]) => [...all.values()].filter((ex) => types.includes(ex.type)).map((ex) => ({ ex, st: stateOf(answers, ex.id) })).filter(({ ex, st }) => finished(status(ex, st)));
  return { date: today(), ids: [...pickWarmup(pool(CHECKED_TYPES), w.seen), ...pickWarmup(pool(WRITTEN), w.seen).slice(0, config.warmup.written)], answered: {} };
}

/** Today's warm-up. Reading it changes nothing on disk. */
export async function warmupView(s: Space) {
  if (!config.warmup.enabled) throw new AppError(404, "Unknown action");
  const all = await exercises(s);
  const [progress, answers] = await Promise.all([loadProgress(s), loadAnswers(s)]);
  const w = { ...blank(), ...progress.warmup }, t = todaysSet(w, all, answers);
  return {
    size: config.warmup.size, ids: t.ids, exercises: t.ids.map((id: string) => shown(all.get(id)!, t.answered[id])),
    done: t.ids.length > 0 && t.ids.every((id) => settled(t.answered[id])), right: Object.values(t.answered).filter((a) => a.verdict === "correct").length,
    streak: warmupStreak(w.days), best: w.best,
  };
}

export async function warmupAnswer(s: Space, body: Json) {
  if (!config.warmup.enabled) throw new AppError(404, "Unknown action");
  const all = await exercises(s), ex = all.get(String(body.exercise));
  if (!ex) throw new AppError(404, "Unknown exercise");
  let answer: unknown = null; // a written one's second step only says whether the learner had it
  if (!(WRITTEN.includes(ex.type) && body.self != null)) try { answer = cleanAnswer(ex, body.answer); } catch (err: any) { throw new AppError(400, err.message); }
  return locked(async () => {
    const [progress, answers] = await Promise.all([loadProgress(s), loadAnswers(s)]);
    const w = (progress.warmup = { ...blank(), ...progress.warmup }), t = (w.today = todaysSet(w, all, answers)); // the first answer keeps the set
    if (!t.ids.includes(ex.id)) throw new AppError(409, "This is not in today's warm-up. Reload the page.");
    let result: Pick<Attempt, "verdict" | "feedback" | "wrong">;
    if (WRITTEN.includes(ex.type)) {
      // Two steps: write, then see the model points and say whether you had them.
      const was = t.answered[ex.id];
      if (!was) {
        if (typeof answer !== "string" || !answer.trim()) throw new AppError(400, "Write your answer first");
        t.answered[ex.id] = { at: new Date().toISOString(), answer, verdict: "self" };
        await saveProgress(s, progress);
        return { exercise: shown(ex, t.answered[ex.id]), progress, done: false, streak: warmupStreak(w.days), best: w.best };
      }
      if (was.verdict !== "self") throw new AppError(409, "Already answered in this warm-up");
      if (body.self !== "right" && body.self !== "wrong") throw new AppError(400, "Say whether you had it");
      result = { verdict: body.self === "right" ? "correct" : "incorrect" };
      Object.assign(was, result);
    } else {
      if (t.answered[ex.id]) throw new AppError(409, "Already answered in this warm-up");
      result = check(ex, answer);
      t.answered[ex.id] = { at: new Date().toISOString(), answer, ...result };
    }
    w.seen[ex.id] = today();
    // A due gap from this exercise counts as reviewed, as on a review card.
    const gap = progress.gaps.find((g) => g.source === ex.id && !g.resolved && (!g.reviewDue || g.reviewDue <= today()));
    if (gap) advanceReview(gap, result.verdict === "correct");
    if (t.ids.every((id) => settled(t.answered[id])) && !w.days.includes(today())) {
      w.days = [...w.days, today()].slice(-400);
      w.best = Math.max(w.best ?? 0, warmupStreak(w.days));
    }
    await saveProgress(s, progress);
    return { exercise: shown(ex, t.answered[ex.id]), progress, done: t.ids.every((id) => settled(t.answered[id])), streak: warmupStreak(w.days), best: w.best };
  });
}
