// The daily warm-up: a few exercises from earlier lessons, asked again for five minutes of recall. Most have an instant
// check; written ones (config.warmup.written) are checked by the learner against the model points. No AI, no cost. A right answer to an exercise whose gap is due counts as its review.
// What the learner did is kept in progress.warmup: { today: { date, ids, answered }, seen: { id: date }, days: [date], best }.
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { locked } from "../storage/files.ts";
import { loadAnswers, loadProgress, saveProgress, type Space } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { bonusLessons, loadCourse, loadLessons, stateOf } from "./course.ts";
import { addDays, day, localDay, today, weekOf } from "./dates.ts";
import { check, cleanAnswer, emptyState, finished, publicView, status, type Exercise } from "./exercises.ts";
import { REVIEW_STEPS } from "./progress.ts";

const CHECKED = new Set(["choice", "number", "classify", "order", "bug"]);
const WRITTEN = new Set(["text", "explain", "speak"]);

const blank = () => ({ today: null as Json | null, seen: {} as Record<string, string>, days: [] as string[], best: 0 });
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
export function pickWarmup(pool: { ex: Exercise; st: Json }[], seen: Record<string, string>, now = today()): string[] {
  const rested = pool.filter(({ ex }) => !seen[ex.id] || daysBefore(seen[ex.id], now) >= config.warmup.restDays);
  const weight = ({ st }: { st: Json }) => (st.revealed ? 2 : st.attempts.length > 1 ? 1 : 0);
  const when = (id: string, st: Json) => seen[id] ?? (st.attempts.at(-1)?.at ? localDay(st.attempts.at(-1).at) : "");
  return rested.sort((a, b) => weight(b) - weight(a) || when(a.ex.id, a.st).localeCompare(when(b.ex.id, b.st)) || a.ex.id.localeCompare(b.ex.id))
    .slice(0, config.warmup.size).map(({ ex }) => ex.id);
}

async function exercises(s: Space): Promise<Map<string, Exercise>> {
  const course = await loadCourse(s);
  return new Map([...(await loadLessons(s, course)), ...(await bonusLessons(s))].flatMap((l) => l.exercises).map((e) => [e.id, e]));
}

/** How a warm-up exercise looks: fresh, without its lesson attempts, and with the answer once it was tried today.
 *  A written one carries its model points only after the learner wrote something. */
function shown(ex: Exercise, answered: Json | undefined): Json {
  if (WRITTEN.has(ex.type)) {
    return { id: ex.id, type: ex.type, title: ex.title ?? "Exercise", prompt: ex.prompt, selfCheck: true, ...(answered ? { text: answered.answer, verdict: answered.verdict, reference: { points: ex.rubric ?? [], explanation: ex.explanation ?? "", say: ex.say ?? [] } } : {}) };
  }
  const st = { ...emptyState(), attempts: answered ? [answered] : [], revealed: Boolean(answered) };
  return { ...publicView(ex, st), needsConfidence: false, hintCount: 0, hints: [], canDispute: false, disputes: [], formKind: "warmup" };
}
const settled = (a: Json | undefined) => a != null && a.verdict !== "self";

/** Today's warm-up, chosen once a day and kept, so reloading does not change it. */
export async function warmupView(s: Space): Promise<Json> {
  if (!config.warmup.enabled) throw new AppError(404, "Unknown action");
  const all = await exercises(s);
  return locked(async () => {
    const [progress, answers] = await Promise.all([loadProgress(s), loadAnswers(s)]);
    const w = (progress.warmup ??= blank());
    if (w.today?.date !== today() || w.today.ids.some((id: string) => !all.has(id))) {
      const pool = (types: Set<string>) => [...all.values()].filter((ex) => types.has(ex.type)).map((ex) => ({ ex, st: stateOf(answers, ex.id) })).filter(({ ex, st }) => finished(status(ex, st)));
      w.today = { date: today(), ids: [...pickWarmup(pool(CHECKED), w.seen), ...pickWarmup(pool(WRITTEN), w.seen).slice(0, config.warmup.written)], answered: {} };
      await saveProgress(s, progress);
    }
    const t = w.today;
    return {
      size: config.warmup.size, ids: t.ids, exercises: t.ids.map((id: string) => shown(all.get(id)!, t.answered[id])),
      done: t.ids.length > 0 && t.ids.every((id: string) => settled(t.answered[id])), right: Object.values(t.answered).filter((a: any) => a.verdict === "correct").length,
      streak: warmupStreak(w.days), best: w.best,
    };
  });
}

export async function warmupAnswer(s: Space, body: Json): Promise<Json> {
  if (!config.warmup.enabled) throw new AppError(404, "Unknown action");
  const ex = (await exercises(s)).get(String(body.exercise));
  if (!ex) throw new AppError(404, "Unknown exercise");
  let answer: unknown = null; // a written one's second step only says whether the learner had it
  if (!(WRITTEN.has(ex.type) && body.self != null)) try { answer = cleanAnswer(ex, body.answer); } catch (err: any) { throw new AppError(400, err.message); }
  return locked(async () => {
    const progress = await loadProgress(s);
    const w = (progress.warmup ??= blank()), t = w.today;
    if (!t || t.date !== today() || !t.ids.includes(ex.id)) throw new AppError(409, "This is not in today's warm-up. Reload the page.");
    let result: Json;
    if (WRITTEN.has(ex.type)) {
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
    const gap = progress.gaps.find((g: Json) => g.source === ex.id && !g.resolved && (!g.reviewDue || g.reviewDue <= today()));
    if (gap) {
      if (result.verdict === "correct") { gap.streak = (gap.streak ?? 0) + 1; if (gap.streak >= REVIEW_STEPS.length) gap.resolved = today(); else gap.reviewDue = day(REVIEW_STEPS[gap.streak]); }
      else Object.assign(gap, { streak: 0, reviewDue: day(1) });
    }
    if (t.ids.every((id: string) => settled(t.answered[id])) && !w.days.includes(today())) {
      w.days = [...w.days, today()].slice(-400);
      w.best = Math.max(w.best ?? 0, warmupStreak(w.days));
    }
    await saveProgress(s, progress);
    return { exercise: shown(ex, t.answered[ex.id]), progress, done: t.ids.every((id: string) => settled(t.answered[id])), streak: warmupStreak(w.days), best: w.best };
  });
}
