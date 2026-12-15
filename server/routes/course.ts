// Everything about the course that is open: its state, its lessons, and the learner's actions in it.
import { bonusSummary, bonusView, collection, createBonus } from "../../core/domain/bonus.ts";
import { skillMap } from "../../core/domain/skills.ts";
import { config } from "../../core/config.ts";
import { chatClear, chatGap, chatSend, chatView } from "../../core/mentor/chat.ts";
import { bossAnswer, bossBuild, bossStart, bossView } from "../../core/lessons/boss.ts";
import { warmupAnswer, warmupView } from "../../core/domain/warmup.ts";
import { exerciseActions } from "../../core/domain/answers.ts";
import { bonusLessons, loadCourse, loadLessons, stateOf } from "../../core/domain/course.ts";
import { today } from "../../core/domain/dates.ts";
import { dueBriefs } from "../../core/domain/review-brief.ts";
import { publicView, status } from "../../core/domain/exercises.ts";
import { actions, completeFinishedSessions } from "../../core/domain/progress.ts";
import { workDraft, workHint, workSubmit, workView } from "../../core/lessons/work.ts";
import { dispute } from "../../core/lessons/dispute.ts";
import { exportCourse } from "../../core/storage/transfer.ts";
import { AppError } from "../../core/errors.ts";
import { locked } from "../../core/storage/files.ts";
import { loadAnswers, loadBonus, loadProgress, saveProgress, type Space } from "../../core/storage/space.ts";
import type { Json } from "../../core/types.ts";
import type { Routes } from "../routes.ts";

async function state(s: Space): Promise<Json> {
  const course = await loadCourse(s);
  const lessons = await loadLessons(s, course);
  const { progress, answers, bonus } = await locked(async () => {
    const [progress, answers, bonus] = await Promise.all([loadProgress(s), loadAnswers(s), loadBonus(s)]);
    if (completeFinishedSessions(course, lessons, progress, answers)) await saveProgress(s, progress);
    return { progress, answers, bonus };
  });
  const lessonExercises = lessons.flatMap((l) => l.exercises.map((e) => {
    const st = stateOf(answers, e.id);
    return { session: l.session, id: e.id, title: e.title ?? "Exercise", type: e.type, status: status(e, st), attempts: st.attempts.length, hints: st.hints };
  }));
  // Bonus labs are read only when a due gap came from one: most days none does.
  const known = new Set(lessons.flatMap((l) => l.exercises.map((e) => e.id)));
  const due = progress.gaps.filter((g: Json) => !g.resolved && (!g.reviewDue || g.reviewDue <= today()));
  const source = due.some((g: Json) => g.source && !known.has(g.source)) ? [...lessons, ...(await bonusLessons(s))] : lessons;
  const reviewBriefs = dueBriefs(progress, source, answers, today());
  return { courseId: s.id, course, progress, today: today(), lessonExercises, reviewBriefs, bonus: bonusSummary(s, bonus, progress, answers) };
}

export const courseState = state;

export const courseGet: Routes = {
  // The browser names a session; the file path comes from the course plan, never from the request.
  async lesson({ space: s, query }) {
    const course = await loadCourse(s);
    const lesson = (await loadLessons(s, course)).find((l) => l.session === query.get("session"));
    if (!lesson) throw new AppError(404, "This session has no lesson yet");
    const answers = await loadAnswers(s);
    const notes = Object.fromEntries(Object.entries(answers.notes).filter(([k]) => k.startsWith(lesson.session + "#")).map(([k, v]) => [k.split("#")[1], v]));
    return { session: lesson.session, markdown: lesson.markdown, exercises: lesson.exercises.map((e) => publicView(e, stateOf(answers, e.id))), notes };
  },
  work: ({ space, query }) => workView(space, query.get("session")),
  lessonJob: async ({ space, app }) => app.lessons.status(space),
  bonus: ({ space, query }) => bonusView(space, query.get("id")),
  warmup: ({ space }) => warmupView(space),
  chat: ({ space }) => chatView(space),
  boss: ({ space, query }) => bossView(space, query),
  skills: ({ space }) => { if (!config.skills.enabled) throw new AppError(404, "Unknown action"); return skillMap(space); },
  collection: ({ space }) => collection(space),
  export: ({ space, query }) => exportCourse(space, query.get("kind") === "course" ? "course" : "backup"),
};

export const coursePost: Routes = {
  ...Object.fromEntries(Object.entries(exerciseActions).map(([name, run]) => [name, ({ space, body, app }) => run(space, body, app.ai)])) as Routes,
  ...Object.fromEntries(Object.entries(actions).map(([name, run]) => [name, async ({ space, body }) => {
    const course = await loadCourse(space);
    return locked(async () => {
      const progress = await loadProgress(space);
      run(body, progress, course);
      await saveProgress(space, progress);
      return { progress };
    });
  }])) as Routes,
  lessonWrite: ({ space, app }) => app.lessons.start(space),
  lessonStop: async ({ space, app }) => app.lessons.stop(space),
  workSubmit: ({ space, body, app }) => workSubmit(space, body, app.ai),
  workHint: ({ space, body }) => workHint(space, body),
  workDraft: ({ space, body }) => workDraft(space, body),
  bonusCreate: ({ space, app }) => createBonus(space, app.ai),
  dispute: ({ space, body, app }) => dispute(space, body, app.ai),
  warmupAnswer: ({ space, body }) => warmupAnswer(space, body),
  chatSend: ({ space, body, app }) => chatSend(space, body, app.ai),
  chatGap: ({ space, body }) => chatGap(space, body),
  chatClear: ({ space }) => chatClear(space),
  bossBuild: ({ space, body, app }) => bossBuild(space, body, app.ai),
  bossStart: ({ space, body }) => bossStart(space, body),
  bossAnswer: ({ space, body }) => bossAnswer(space, body),
};
