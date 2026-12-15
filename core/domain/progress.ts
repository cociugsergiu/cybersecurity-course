// What the learner has done: sessions, knowledge gaps and the review schedule.
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { uniqueId } from "../storage/files.ts";
import type { Answers, Course, Gap, Json, Progress, SessionLog } from "../types.ts";
import { num, realDate, text } from "../validate.ts";
import { stateOf, validSessionIds, type LessonInfo } from "./course.ts";
import { day, today } from "./dates.ts";
import { finished, status, type Exercise } from "./exercises.ts";

/**
 * An Understand session is complete once every exercise in its lesson is finished.
 * Build, Break and checkpoint sessions are closed by the mentor, who reviews work the app cannot see.
 */
export function completeFinishedSessions(course: Course, lessons: LessonInfo[], progress: Progress, answers: Answers): boolean {
  let changed = false;
  for (const l of lessons) {
    if (l.kind !== "understand" || l.checkpoint || !l.exercises.length) continue;
    if (Object.hasOwn(progress.sessions, l.session) || (progress.reopened ?? []).includes(l.session)) continue;
    if (l.exercises.every((e) => finished(status(e, stateOf(answers, e.id))))) {
      progress.sessions[l.session] = { date: today(), hours: Number(course.sessionHours) || config.course.sessionHours, notes: "Completed when every exercise was finished. Adjust the hours if they differ.", auto: true };
      changed = true;
    }
  }
  return changed;
}

// Spaced review: a gap comes back after 3 days, then 7, 21 and 60. Four correct reviews in a row close it.
export const REVIEW_STEPS = config.review.steps;
type Restarted<G> = Omit<G, "streak" | "reviewDue" | "resolved"> & { streak: number; reviewDue: string; resolved: null };
export const restartReview = <G extends Partial<Gap>>(gap: G): Restarted<G> => Object.assign(gap, { streak: 0, reviewDue: day(REVIEW_STEPS[0]), resolved: null });
/** One review of a gap: right moves it to the next step (and closes it after the last), wrong brings it back tomorrow. */
export function advanceReview(gap: Gap, right: boolean): Gap {
  if (!right) return Object.assign(gap, { streak: 0, reviewDue: day(1) });
  gap.streak = (Number(gap.streak) || 0) + 1;
  if (gap.streak >= REVIEW_STEPS.length) gap.resolved = today();
  else gap.reviewDue = day(REVIEW_STEPS[gap.streak]);
  return gap;
}

export function noteGap(progress: Progress, ex: Exercise, topic: string, notes: string, confident: boolean) {
  const id = "g-" + ex.id;
  const existing = progress.gaps.find((g) => g.id === id);
  if (existing) {
    const due = existing.resolved ? "" : existing.reviewDue; // an open gap keeps an earlier due date
    if (due && due < restartReview(existing).reviewDue) existing.reviewDue = due;
    Object.assign(existing, { notes: notes || existing.notes, priority: Boolean(existing.priority || confident) });
    return;
  }
  progress.gaps.push(restartReview({ id, topic: ex.topic || topic || ex.title || "Exercise " + ex.id, notes, noted: today(), source: ex.id, priority: confident }));
}

/** What has been studied: finished or started lessons, with the topics their exercises tested. */
export const studiedSoFar = (lessons: LessonInfo[], progress: Progress, answers: Answers) =>
  lessons.filter((l) => Object.hasOwn(progress.sessions, l.session) || l.exercises.some((e) => stateOf(answers, e.id).attempts.length))
    .map((l) => ({ title: l.title, topics: l.exercises.map((e) => String(e.topic ?? e.title ?? "")).filter(Boolean).slice(0, 12) }));

/** Open gaps, most important first. learner marks a topic the learner typed, which is untrusted text. */
export const openGaps = (progress: Progress) =>
  progress.gaps.filter((g) => !g.resolved)
    .sort((a, b) => Number(Boolean(b.priority)) - Number(Boolean(a.priority)) || String(a.reviewDue).localeCompare(String(b.reviewDue)))
    .slice(0, 8).map((g) => ({ topic: String(g.topic).slice(0, 200), learner: g.source === "self" }));

// ---------- simple actions: change progress.json and return it ----------

export const actions: Record<string, (body: Json, progress: Progress, course: Course) => void> = {
  task(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new AppError(400, "Unknown session");
    const index = num(body.index, 0, 49, "index");
    if (!Number.isInteger(index) || typeof body.done !== "boolean") throw new AppError(400, "Bad task");
    const list: boolean[] = progress.tasks[session] ?? [];
    while (list.length <= index) list.push(false);
    list[index] = body.done;
    progress.tasks[session] = list;
  },
  session(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new AppError(400, "Unknown session");
    const entry: SessionLog = {
      date: body.date == null || body.date === "" ? today() : realDate(body.date),
      hours: num(body.hours, 0.25, 24, "hours"),
      notes: text(body.notes ?? "", 2000, "notes"),
    };
    if (body.quizTotal != null && body.quizTotal !== 0) {
      const total = num(body.quizTotal, 1, 200, "quiz total");
      entry.quiz = { score: num(body.quizScore, 0, total, "quiz score"), total };
    }
    progress.sessions[session] = entry;
    progress.reopened = (progress.reopened ?? []).filter((id: string) => id !== session);
  },
  hours(body, progress) {
    const session = text(body.session, 20, "session");
    if (!Object.hasOwn(progress.sessions, session)) throw new AppError(404, "That session is not logged yet");
    const entry = progress.sessions[session];
    entry.hours = num(body.hours, 0.25, 24, "hours");
    delete entry.auto;
  },
  reopen(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new AppError(400, "Unknown session");
    delete progress.sessions[session];
    // Remembered so that finished exercises do not log the session again a moment later.
    progress.reopened = [...new Set([...(progress.reopened ?? []), session])];
  },
  // A hidden flag found on the Today screen. Decoration only; it counts nothing but itself.
  flagFound(_body, progress) {
    progress.flagsFound = Math.min(9999, (Number(progress.flagsFound) || 0) + 1);
  },
  pace(body, progress) {
    progress.plannedPace = num(body.pace, 0.5, 14, "pace");
  },
  gapAdd(body, progress) {
    const topic = text(body.topic, 200, "topic");
    if (!topic) throw new AppError(400, "Give the gap a topic");
    progress.gaps.push(restartReview({ id: "g" + uniqueId(), topic, notes: text(body.notes ?? "", 2000, "notes"), noted: today(), source: "self" }));
  },
  gapResolve(body, progress) {
    const gap = progress.gaps.find((g) => g.id === body.id);
    if (!gap) throw new AppError(404, "No such gap");
    if (body.resolved === false) restartReview(gap); else gap.resolved = today();
  },
};
