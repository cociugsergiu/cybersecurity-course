// Everything that happens to an exercise: answering, hints, drafts, notes and reviews.
import { assess } from "../ai/assess.ts";
import type { Ai } from "../ai/engine.ts";
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { locked } from "../storage/files.ts";
import { loadAnswers, loadProgress, saveAnswers, saveProgress, type Space } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { text } from "../validate.ts";
import { bonusLessons, loadCourse, loadLessons, stateOf, validSessionIds } from "./course.ts";
import { day, today } from "./dates.ts";
import { AI_TYPES, check, cleanAnswer, currentQuestion, finished, hintsOpen, publicView, status, type ExState } from "./exercises.ts";
import { completeFinishedSessions, noteGap, REVIEW_STEPS } from "./progress.ts";
import { reviewBrief } from "./review-brief.ts";

export async function findExercise(s: Space, id: unknown) {
  const course = await loadCourse(s);
  const lessons = await loadLessons(s, course);
  for (const lesson of [...lessons, ...(await bonusLessons(s))]) {
    const ex = lesson.exercises.find((e) => e.id === id);
    if (ex) return { course, lessons, lesson, ex };
  }
  throw new AppError(404, "Unknown exercise");
}

const MAX_WRITTEN_MISSES = config.review.maxWrittenMisses;

export const exerciseActions: Record<string, (s: Space, body: Json, ai: Ai) => Promise<Json>> = {
  // Submit an answer (or, for a predict exercise, lock in the prediction first).
  async answer(s, body, ai) {
    const { course, lessons, lesson, ex } = await findExercise(s, body.exercise);
    const read = async () => { const answers = await loadAnswers(s); return { answers, st: stateOf(answers, ex.id) }; };
    const mustBeOpen = (st: ExState) => { if (finished(status(ex, st))) throw new AppError(409, "This exercise is already finished"); };

    if (ex.type === "predict") {
      const locking = await locked(async () => {
        const { answers, st } = await read();
        mustBeOpen(st);
        if (st.prediction != null) return null;
        st.prediction = text(body.prediction, 3000, "prediction");
        if (!st.prediction) throw new AppError(400, "Write your prediction first");
        answers.exercises[ex.id] = st;
        await saveAnswers(s, answers);
        return { exercise: publicView(ex, st) };
      });
      if (locking) return locking;
    }

    let answer: any;
    try { answer = cleanAnswer(ex, body.answer); } catch (err: any) { throw new AppError(400, err.message); }
    const needsConfidence = !["flag", "output"].includes(ex.type);
    const confidence = needsConfidence ? body.confidence : undefined;
    if (needsConfidence && !["low", "medium", "high"].includes(confidence)) throw new AppError(400, "Say how sure you are before sending");
    const sure = confidence === "high";
    const rubric: string[] = ex.rubric ?? [];

    // The files are loaded fresh inside the queue, after any slow assessment, so nothing saved meanwhile is lost.
    const record = (seen: number | null, judge: (st: ExState, progress: Json) => Json) => locked(async () => {
      const [progress, { answers, st }] = await Promise.all([loadProgress(s), read()]);
      mustBeOpen(st);
      if (seen != null && st.attempts.length !== seen) throw new AppError(409, "This exercise changed while your answer was being assessed. Send it again.");
      if (st.attempts.at(-1)?.verdict === "pending") st.attempts.pop(); // a resend replaces an unassessed answer
      const first = st.attempts.length === 0;
      const attempt: Json = { at: new Date().toISOString(), question: currentQuestion(ex, st), answer, confidence, ...judge(st, progress) };
      if (attempt.verdict === "correct" && first && confidence === "low") noteGap(progress, ex, "", "Right first time, but you said you were guessing. It comes back for review to make sure it was not luck.", false);
      st.attempts.push(attempt);
      st.draft = "";
      answers.exercises[ex.id] = st;
      completeFinishedSessions(course, lessons, progress, answers);
      await saveAnswers(s, answers);
      await saveProgress(s, progress);
      return { exercise: publicView(ex, st), progress };
    });

    if (!AI_TYPES.has(ex.type)) {
      return record(null, (st, progress) => {
        const result = check(ex, answer);
        if (result.verdict === "incorrect") {
          const secondMiss = st.attempts.length >= 1;
          const recall = !["output", "flag"].includes(ex.type); // a paste or a flag is found by doing the work, never handed over
          if (recall && secondMiss) st.revealed = true; // show the solution; the gap brings the topic back later
          if (recall && (secondMiss || sure)) noteGap(progress, ex, "", secondMiss ? "Missed twice in an exercise." : "You were certain, and it was wrong.", sure);
        }
        return result;
      });
    }

    // Written answers: assess first (slow, outside the queue), then record.
    const { st: before } = await read();
    mustBeOpen(before);
    const had = new Set(before.covered ?? []);
    const remaining = rubric.map((_r, i) => i).filter((i) => !had.has(i)); // only what the learner has not shown yet
    const { result, reason } = await assess(ai, {
      course,
      lesson: lesson.title, question: currentQuestion(ex, before), original: ex.type === "predict" ? ex.question : ex.prompt,
      rubric: remaining.map((i) => rubric[i]),
      context: [ex.context, ex.type === "predict" ? `The real result shown to the learner after predicting: ${ex.reveal}` : "",
        ex.type === "speak" ? "The answer was spoken aloud and turned into text by speech recognition. Ignore spelling, punctuation and misheard words that come from the transcription; judge the words and content, never the accent." : ""].filter(Boolean).join(" "),
      answer, prediction: ex.type === "predict" ? before.prediction : undefined,
    });
    return record(before.attempts.length, (st, progress) => {
      if (!result) return { verdict: "pending", feedback: `Saved. It could not be assessed yet (${reason}). Send it again later, or ask your mentor if you have one.` };
      const now = result.covered.map((i) => remaining[i]).filter((i) => i !== undefined);
      st.covered = [...new Set([...(st.covered ?? []), ...now])].sort((a, b) => a - b);
      const complete = result.verdict === "correct" || (rubric.length > 0 && st.covered.length === rubric.length);
      if (complete) return { verdict: "correct", feedback: result.feedback, covered: now };
      const misses = st.attempts.filter((a) => a.verdict === "partly" || a.verdict === "incorrect").length + 1;
      if (result.verdict === "incorrect" || sure || misses >= 2) noteGap(progress, ex, result.gapTopic, result.feedback, sure);
      if (misses >= MAX_WRITTEN_MISSES) {
        st.revealed = true;
        noteGap(progress, ex, result.gapTopic, result.feedback, sure);
        return { ...result, followUp: "", covered: now };
      }
      return { ...result, covered: now };
    });
  },

  hint(s, body) {
    return locked(async () => {
      const { ex } = await findExercise(s, body.exercise);
      const answers = await loadAnswers(s);
      const st = stateOf(answers, ex.id);
      if (!hintsOpen(ex, st)) throw new AppError(409, "Lock in your prediction first");
      st.hints = Math.min((ex.hints ?? []).length, st.hints + 1);
      answers.exercises[ex.id] = st;
      await saveAnswers(s, answers);
      return { exercise: publicView(ex, st) };
    });
  },

  draft(s, body) {
    return locked(async () => {
      const { ex } = await findExercise(s, body.exercise);
      const answers = await loadAnswers(s);
      const st = stateOf(answers, ex.id);
      st.draft = text(body.text, 6000, "draft");
      answers.exercises[ex.id] = st;
      await saveAnswers(s, answers);
      return { ok: true };
    });
  },

  note(s, body) {
    return locked(async () => {
      const course = await loadCourse(s);
      const session = text(body.session, 20, "session");
      const section = text(body.section, 80, "section");
      if (!validSessionIds(course).has(session) || !/^[a-z0-9-]+$/.test(section)) throw new AppError(400, "Unknown section");
      const answers = await loadAnswers(s);
      const key = `${session}#${section}`;
      const value = text(body.text, 10000, "note");
      if (value) answers.notes[key] = value; else delete answers.notes[key];
      await saveAnswers(s, answers);
      return { ok: true };
    });
  },

  // Review card for a knowledge gap: explain it and be assessed, or compare with the reference and grade yourself.
  async review(s, body, ai) {
    const dueGap = (progress: Json) => {
      const gap = progress.gaps.find((g: Json) => g.id === body.gap && !g.resolved);
      if (!gap) throw new AppError(404, "No such open gap");
      if (gap.reviewDue && gap.reviewDue > today()) throw new AppError(409, `This gap is not due for review until ${gap.reviewDue}`);
      return gap;
    };
    const gap = dueGap(await loadProgress(s));
    const course = await loadCourse(s);
    const lessons = [...(await loadLessons(s, course)), ...(await bonusLessons(s))];
    const ex = lessons.flatMap((l) => l.exercises).find((e) => e.id === gap.source);
    const brief = reviewBrief(gap, lessons, await loadAnswers(s));
    const exDone = ex ? !brief.open : false;
    const written = ex && AI_TYPES.has(ex.type);

    if (body.reveal === true) {
      // The reference to grade yourself against. An exercise still in progress keeps its solution to itself.
      if (ex && !exDone) return { reference: { points: [], explanation: "The exercise this came from is still open in its lesson. Finish it there first; its solution is the reference." } };
      return { reference: { points: written ? ex!.rubric ?? [] : [], explanation: ex ? ex.explanation ?? "" : gap.notes ?? "" } };
    }

    let verdict: string, feedback = "";
    if (body.self === "good" || body.self === "again") {
      verdict = body.self === "good" ? "correct" : "incorrect";
    } else {
      const answer = text(body.answer, 6000, "answer");
      if (!answer) throw new AppError(400, "Write your explanation first");
      const { result, reason } = await assess(ai, {
        course,
        lesson: "Review of an earlier knowledge gap",
        question: ex ? `Explain in your own words: ${gap.topic}, as it applies to the original exercise.` : "Explain in your own words the topic named below.",
        original: ex ? brief.question : undefined,
        learnerTopic: ex ? undefined : String(gap.topic), // a gap the learner added is the learner's own text
        rubric: brief.checks,
        context: [
          "This is a spaced review of a topic the learner missed before. The learner was shown the original exercise and, when it is finished, every rubric point below, and wrote to cover them.",
          "Judge only against those points: a short answer that covers each point in substance is correct. Do not ask for depth, terms or examples the points do not require, and do not mark a general answer down for being general when it covers them.",
          ex ? [ex.explanation, ex.context].filter(Boolean).join(" ") : "",
        ].filter(Boolean).join(" "),
        answer,
      });
      if (!result) return { unavailable: true, reason };
      verdict = result.verdict;
      feedback = [result.feedback, result.reteach].filter(Boolean).join(" ");
    }
    return locked(async () => {
      const progress = await loadProgress(s);
      const fresh = dueGap(progress); // checked again: a double click must not count as two reviews
      if (verdict === "correct") {
        fresh.streak = (fresh.streak ?? 0) + 1;
        if (fresh.streak >= REVIEW_STEPS.length) fresh.resolved = today();
        else fresh.reviewDue = day(REVIEW_STEPS[fresh.streak]);
      } else {
        Object.assign(fresh, { streak: 0, reviewDue: day(1) });
      }
      await saveProgress(s, progress);
      return { verdict, feedback, progress, resolved: Boolean(fresh.resolved), nextReview: fresh.reviewDue };
    });
  },
};
