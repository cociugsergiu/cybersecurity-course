// What a review card shows before the learner writes, and what the assessor judges against: the question the gap came
// from, the lesson it was in, and the points a complete answer covers. Both use this one brief, so the learner is never
// checked against points they could not see.
import type { Answers, Gap, Progress } from "../types.ts";
import { stateOf, type LessonInfo } from "./course.ts";
import { AI_TYPES, finished, status } from "./exercises.ts";

export type ReviewBrief = {
  question: string;   // the original exercise's question, or the topic for a gap without one
  lesson: string;     // the lesson's title, "" when the gap did not come from a lesson
  session: string;    // its session id, for a link
  checks: string[];   // the points shown to the learner and given to the assessor as its rubric
  open: boolean;      // the exercise is still unfinished in its lesson, so its points stay hidden
};

/** The brief for one gap. lessons may include bonus labs. */
export function reviewBrief(gap: Gap, lessons: LessonInfo[], answers: Answers): ReviewBrief {
  const topic = String(gap.topic ?? "");
  const lesson = lessons.find((l) => l.exercises.some((e) => e.id === gap.source));
  const ex = lesson?.exercises.find((e) => e.id === gap.source);
  if (!lesson || !ex) {
    return { question: `Explain in your own words: ${topic}`, lesson: "", session: "", open: false,
      checks: ["Explains the topic correctly, in substance: what it is, why it matters, and one concrete example"] };
  }
  const open = !finished(status(ex, stateOf(answers, ex.id)));
  const rubric = AI_TYPES.has(ex.type) && Array.isArray(ex.rubric) ? ex.rubric.map(String).filter(Boolean) : [];
  const checks = rubric.length ? rubric : [
    `Explains the idea the question tests (${topic}) correctly, in substance`,
    "Says why the right answer is right, with the reasoning, not only the answer",
  ];
  return { question: String(ex.type === "predict" ? ex.question : ex.prompt), lesson: lesson.title, session: lesson.session, open, checks };
}

/** Briefs for the gaps that are due today, keyed by gap id, for the review cards. */
export function dueBriefs(progress: Progress, lessons: LessonInfo[], answers: Answers, todayIs: string): Record<string, ReviewBrief> {
  const out: Record<string, ReviewBrief> = {};
  for (const g of progress.gaps ?? []) {
    if (g.resolved || (g.reviewDue && g.reviewDue > todayIs)) continue;
    const b = reviewBrief(g, lessons, answers);
    out[g.id] = b.open ? { ...b, checks: [] } : b; // an unfinished exercise keeps its answer points to itself
  }
  return out;
}
