// The learner's files of one course, read for a page. Reading never writes: nothing here saves.
import { loadAnswers, loadBonus, loadProgress, type Space } from "../storage/space.ts";
import type { Answers, Bonus, Course, Progress } from "../types.ts";
import type { LessonInfo } from "./course.ts";
import { completeFinishedSessions } from "./progress.ts";

/**
 * Progress, answers and bonus labs as the page should see them. An Understand session whose exercises are all finished
 * shows as done, as completeFinishedSessions would record it, but only in what is returned; it is saved by the next
 * change that records an answer (answers.ts and dispute.ts call completeFinishedSessions before they save).
 */
export async function readCourseState(s: Space, course: Course, lessons: LessonInfo[]): Promise<{ progress: Progress; answers: Answers; bonus: Bonus }> {
  const [progress, answers, bonus] = await Promise.all([loadProgress(s), loadAnswers(s), loadBonus(s)]);
  completeFinishedSessions(course, lessons, progress, answers);
  return { progress, answers, bonus };
}
