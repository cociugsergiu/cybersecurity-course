// The open course as the page sees it, and the plain progress changes. Reading never writes: a GET changes no file.
import { bonusSummary } from "./domain/bonus.ts";
import { bonusLessons, loadCourse, loadLessons, stateOf } from "./domain/course.ts";
import { today } from "./domain/dates.ts";
import { publicView, status } from "./domain/exercises.ts";
import { actions, completeFinishedSessions } from "./domain/progress.ts";
import { readCourseState } from "./domain/state.ts";
import { dueBriefs } from "./domain/review-brief.ts";
import { AppError } from "./errors.ts";
import { locked } from "./storage/files.ts";
import { loadAnswers, loadProgress, saveProgress, type Space } from "./storage/space.ts";
import type { Json, Progress } from "./types.ts";

/** Everything the page shows for one course. Sessions whose exercises are all finished show as done (readCourseState,
 *  in memory only); they are saved with the next change (progressAction, an answer or a dispute), never by reading.
 *  Until then progress.json on disk does not list them as done yet (a backup export works them out the same way). */
export async function courseState(s: Space) {
  const course = await loadCourse(s);
  const lessons = await loadLessons(s, course);
  const { progress, answers, bonus } = await readCourseState(s, course, lessons);
  const lessonExercises = lessons.flatMap((l) => l.exercises.map((e) => {
    const st = stateOf(answers, e.id);
    return { session: l.session, id: e.id, title: e.title ?? "Exercise", type: e.type, status: status(e, st), attempts: st.attempts.length, hints: st.hints };
  }));
  // Bonus labs are read only when a due gap came from one: most days none does.
  const known = new Set(lessons.flatMap((l) => l.exercises.map((e) => e.id)));
  const due = progress.gaps.filter((g) => !g.resolved && (!g.reviewDue || g.reviewDue <= today()));
  const source = due.some((g) => g.source && !known.has(g.source)) ? [...lessons, ...(await bonusLessons(s))] : lessons;
  const reviewBriefs = dueBriefs(progress, source, answers, today());
  return { courseId: s.id, course, progress, today: today(), lessonExercises, reviewBriefs, bonus: bonusSummary(s, bonus, progress, answers) };
}
/** What GET /api/state sends for the open course. */
export type CourseState = Awaited<ReturnType<typeof courseState>>;

/** One lesson with its exercises as the learner may see them. The file comes from the course plan, never from the request. */
export async function lessonView(s: Space, session: string | null) {
  const course = await loadCourse(s);
  const lesson = (await loadLessons(s, course)).find((l) => l.session === session);
  if (!lesson) throw new AppError(404, "This session has no lesson yet");
  const answers = await loadAnswers(s);
  const notes = Object.fromEntries(Object.entries(answers.notes).filter(([k]) => k.startsWith(lesson.session + "#")).map(([k, v]) => [k.split("#")[1], v]));
  return { session: lesson.session, markdown: lesson.markdown, exercises: lesson.exercises.map((e) => publicView(e, stateOf(answers, e.id))), notes };
}

export const progressActions = Object.keys(actions);

/** A plain progress change (log a session, tick a task, add a gap…). Also saves sessions that finished meanwhile. */
export async function progressAction(s: Space, name: string, body: Json): Promise<{ progress: Progress }> {
  if (!Object.hasOwn(actions, name)) throw new AppError(404, "Unknown action");
  const course = await loadCourse(s);
  const lessons = await loadLessons(s, course);
  return locked(async () => {
    const [progress, answers] = await Promise.all([loadProgress(s), loadAnswers(s)]);
    completeFinishedSessions(course, lessons, progress, answers);
    actions[name](body, progress, course);
    await saveProgress(s, progress);
    return { progress };
  });
}
