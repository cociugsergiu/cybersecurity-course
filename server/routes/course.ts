// Everything about the course that is open: its lessons, and the learner's actions in it. Each handler only hands the
// request's input to core/ and returns what comes back; the state itself is core/course-state.ts.
import { collection, bonusView, createBonus } from "../../core/domain/bonus.ts";
import { skillMap } from "../../core/domain/skills.ts";
import { chatClear, chatGap, chatSend, chatView } from "../../core/mentor/chat.ts";
import { bossAnswer, bossBuild, bossStart, bossView } from "../../core/lessons/boss.ts";
import { warmupAnswer, warmupView } from "../../core/domain/warmup.ts";
import { exerciseActions } from "../../core/domain/answers.ts";
import { lessonView, progressAction, progressActions } from "../../core/course-state.ts";
import { workDraft, workHint, workSubmit, workView } from "../../core/lessons/work.ts";
import { dispute } from "../../core/lessons/dispute.ts";
import { exportCourse } from "../../core/storage/transfer.ts";
import type { Routes } from "../routes.ts";

export const courseGet: Routes = {
  lesson: ({ space, query }) => lessonView(space, query.get("session")),
  work: ({ space, query }) => workView(space, query.get("session")),
  lessonJob: async ({ space, app }) => app.lessons.status(space),
  bonus: ({ space, query }) => bonusView(space, query.get("id")),
  warmup: ({ space }) => warmupView(space),
  chat: ({ space }) => chatView(space),
  boss: ({ space, query }) => bossView(space, query),
  skills: ({ space }) => skillMap(space),
  collection: ({ space }) => collection(space),
  export: ({ space, query }) => exportCourse(space, query.get("kind") === "course" ? "course" : "backup"),
};

export const coursePost: Routes = {
  ...Object.fromEntries(Object.entries(exerciseActions).map(([name, run]) => [name, ({ space, body, app }) => run(space, body, app.ai)])) as Routes,
  ...Object.fromEntries(progressActions.map((name) => [name, ({ space, body }) => progressAction(space, name, body)])) as Routes,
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
