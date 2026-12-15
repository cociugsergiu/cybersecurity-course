// What each kind of saved case runs. A kind takes the case's input and returns what the app's AI step produced.
// To add a kind: add a function here and write cases with "kind" set to its name.
import type { Ai } from "../../core/ai/engine.ts";
import { assess, type AssessInput } from "../../core/ai/assess.ts";
import { withDefaults } from "../../core/domain/pack.ts";
import { judgeDispute } from "../../core/lessons/dispute.ts";
import { reviewWork } from "../../core/lessons/work.ts";
import { write, type Brief } from "../../core/lessons/write.ts";
import { intake } from "../../core/planner/stages.ts";
import type { Json } from "../../core/types.ts";

/** The course a case runs in: a few fields, the rest filled in as for any course. */
const courseOf = (c: Json) => withDefaults({ phases: [{ name: "Phase", category: "Core", sessions: 3, why: "", understand: [], build: [], break: [], checkpoint: "" }], categories: ["Core"], ...c });

export const kinds: Record<string, { purpose: string; run: (ai: Ai, input: Json) => Promise<Json> }> = {
  assess: {
    purpose: "assess",
    async run(ai, i) {
      const { result, reason } = await assess(ai, { ...(i as AssessInput), course: courseOf(i.course) });
      if (!result) throw new Error(`not assessed: ${reason}`);
      return result;
    },
  },
  intake: {
    purpose: "intake",
    run: async (ai, i) => ({ questions: await intake({ ai, about: i.about, signal: AbortSignal.timeout(300_000) }) }),
  },
  lesson: {
    purpose: "lesson",
    run: (ai, i) => {
      const course = courseOf(i.course);
      const phase = { n: 1, id: "p1", sessions: 4, plan: [], ...i.phase };
      const b: Brief = { course, phase, k: i.k ?? 1, session: "p1-s" + (i.k ?? 1), checkpoint: false, past: i.past ?? [], gaps: i.gaps ?? [], profile: i.profile ?? "" };
      return write(ai, b, AbortSignal.timeout(1_200_000));
    },
  },
  work: {
    purpose: "work",
    run: (ai, i) => reviewWork(ai, courseOf(i.course), i.task, i.criteria, i.answer),
  },
  dispute: {
    purpose: "dispute",
    run: (ai, i) => judgeDispute(ai, { course: courseOf(i.course), ex: i.exercise, lessonTitle: i.lessonTitle ?? "Lesson", lessonText: i.lessonText ?? "", last: i.last, objection: i.objection, open: i.open ?? true }),
  },
};
