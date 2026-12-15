// Exercise engine: reads exercises out of lesson files and checks the answers that have one right solution.
// Written answers are judged in core/ai/assess.ts.
//
// Security notes:
// - Lesson files hold the answers, rubrics and hints. The browser only ever receives publicView(),
//   so checking happens here on the server. A check done in the browser can be read and bypassed.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { config } from "../config.ts";
import { inside } from "../paths.ts";
import { compilePattern, MAX_STATES, PatternError } from "./pattern.ts";
import type { ExState } from "../types.ts";

export type { Attempt, ExState } from "../types.ts";

/** An expected pattern of an output exercise. message: what to say when the pasted output does not match. */
export type OutputPattern = { pattern: string; flags?: string; message: string };
/** What every exercise may have. The loader checks id and type; the rest is as the lesson file wrote it. */
type Base = {
  id: string; title?: string; topic?: string; prompt: string; hints?: string[]; explanation?: string; context?: string;
  rubric?: string[]; fixed?: boolean;
};
/** One exercise of a lesson, by type. text, explain, speak and predict are judged by the AI against the rubric. */
export type Exercise =
  | (Base & { type: "text" | "explain" })
  | (Base & { type: "speak"; say?: string[] })
  | (Base & { type: "predict"; question: string; reveal: string })
  | (Base & { type: "choice"; options: string[]; answer: number | number[] })
  /** tolerance: relative share of the answer (default 0.02). within: absolute margin, in the answer's unit. Either suffices. */
  | (Base & { type: "number"; answer: number; tolerance?: number; within?: number; unit?: string })
  | (Base & { type: "classify"; categories: string[]; items: { text: string; answer: string }[] })
  | (Base & { type: "order"; items: string[] })
  | (Base & { type: "output"; expect?: OutputPattern[] })
  | (Base & { type: "bug"; code: string; answer: number | number[] })
  | (Base & { type: "flag"; sha256: string });
export type ExerciseType = Exercise["type"];
export type Status = "todo" | "doing" | "pending" | "done" | "shown";
/** Finished means nothing more to do here: solved, or the solution was shown after repeated misses. */
export const finished = (s: Status) => s === "done" || s === "shown";

export const AI_TYPES = new Set(["text", "explain", "predict", "speak"]);
const TYPES = new Set(["text", "explain", "predict", "speak", "choice", "number", "classify", "order", "output", "bug", "flag"]);
/** Found by doing the work (a pasted output, a flag), so there is no "how sure are you" and no solution handed over. */
export const NO_CONFIDENCE = new Set(["flag", "output"]);
/** Types with an instant check and one right answer that can be shown: what warm-ups and boss fights ask. */
export const CHECKED_TYPES = ["choice", "number", "classify", "order", "bug"] as const;
/** The smallest difference a number answer may have, so floating-point noise is never marked wrong. */
export const MIN_TOLERANCE = 1e-6;
/** The margin around an answer of 0 when the exercise sets no "within": a share of 0 is 0, so a relative tolerance alone
 *  would demand an exact 0. 0.005 accepts any value that rounds to 0.00 at two decimals; an exercise whose learners may
 *  round more coarsely sets "within" itself. */
export const ZERO_WITHIN = 0.005;
const DEFAULT_TOLERANCE = 0.02;
const BLOCK = /^```exercise\n([\s\S]*?)\n```$/gm;

export function emptyState(): ExState {
  return { attempts: [], hints: 0, prediction: null, draft: "" };
}

/** Split a lesson into Markdown (with a marker where each exercise sits) and its exercise definitions. */
export async function loadLesson(courseDir: string, relPath: string): Promise<{ markdown: string; exercises: Exercise[] }> {
  const file = inside(courseDir, relPath, [".md"]);
  const source = (await readFile(file, "utf8")).replace(/\r/g, "");
  const exercises: Exercise[] = [];
  const markdown = source.replace(BLOCK, (_all, json) => {
    const ex = JSON.parse(json) as Exercise;
    if (!/^[a-z0-9-]{3,40}$/.test(ex.id ?? "") || !TYPES.has(ex.type)) throw new Error(`Bad exercise in ${relPath}: ${ex.id}`);
    if (exercises.some((e) => e.id === ex.id)) throw new Error(`Duplicate exercise id ${ex.id}`);
    if (ex.type === "bug" && ![ex.answer].flat().every((n) => Number.isInteger(n))) throw new Error(`The answer of ${ex.id} must be line numbers`);
    if (ex.type === "number") { const why = numberProblem(ex); if (why) throw new Error(`The number exercise ${ex.id} ${why}`); }
    if (ex.type === "output") {
      const why = expectProblem(ex.expect ?? []);
      if (why) throw new Error(`The output exercise ${ex.id}: ${why}`);
    }
    exercises.push(ex);
    return `@@exercise:${ex.id}@@`;
  });
  // A fence that was meant as an exercise but is mistyped would be sent to the browser as a code block, answers included.
  if (/^\s*(```|~~~)\s*exercise/im.test(markdown)) throw new Error(`Malformed exercise block in ${relPath}`);
  return { markdown, exercises };
}

/** Why the answer and margins of a number exercise do not hold together, or null when they do. ex may come straight from a
 *  lesson file or an AI reply. Margins are capped at the size of the answer (or 1, for small answers): wider would accept
 *  nearly anything. */
export function numberProblem(ex: any): string | null {
  if (typeof ex?.answer !== "number" || !Number.isFinite(ex.answer)) return "needs a number as its answer";
  const cap = Math.max(1, Math.abs(ex.answer));
  if (ex.tolerance != null && !(typeof ex.tolerance === "number" && ex.tolerance >= 0 && ex.tolerance <= 1)) return "has a tolerance that is not a share from 0 to 1";
  if (ex.within != null && !(typeof ex.within === "number" && ex.within >= 0 && ex.within <= cap)) return `has a "within" that is not a number from 0 to ${cap}`;
  return null;
}

/** Whether a number is close enough: within the relative tolerance or the absolute margin, whichever is wider. */
export function numberClose(ex: { answer: number; tolerance?: number; within?: number }, answer: number): boolean {
  const relative = Math.abs(ex.answer) * (ex.tolerance ?? DEFAULT_TOLERANCE);
  const absolute = ex.within ?? (ex.answer === 0 ? ZERO_WITHIN : 0);
  return Math.abs(answer - ex.answer) <= Math.max(relative, absolute, MIN_TOLERANCE);
}

// Output patterns come from lesson files, which can come from someone else, and from AI replies. They run on the linear-time
// matcher in pattern.ts: no backtracking, and the work of one check is bounded by the states of its patterns times the
// answer's length (at most 6000 characters). The caps below keep that small: one exercise's patterns together may have at
// most MAX_STATES states, so the worst check of a whole exercise costs about as much as one pattern at the cap.
const MAX_PATTERN = 300, MAX_EXPECT = 8;
/** Why an expected pattern cannot be used, or null when it can. e comes straight from a lesson file, so anything is possible. */
export function patternProblem(e: any): string | null {
  if (typeof e?.pattern !== "string") return "it has no pattern";
  if (e.pattern.length > MAX_PATTERN) return `it is longer than ${MAX_PATTERN} characters`;
  if (e.flags != null && (typeof e.flags !== "string" || !/^[imsu]{0,4}$/.test(e.flags))) return "its flags can only be i, m, s and u";
  try { compilePattern(e.pattern, e.flags ?? "i"); } catch (err) { return err instanceof PatternError ? err.message : "it does not compile"; }
  return null;
}
/** Why an output exercise's list of expected patterns cannot be used, or null when it can. */
export function expectProblem(list: unknown): string | null {
  if (!Array.isArray(list)) return "the expected patterns must be a list";
  if (list.length > MAX_EXPECT) return `at most ${MAX_EXPECT} expected patterns are allowed`;
  let states = 0;
  for (const e of list) {
    const why = patternProblem(e);
    if (why) return `an expected pattern is not usable: ${why}`;
    states += compilePattern(e.pattern, e.flags ?? "i").size;
  }
  return states > MAX_STATES ? "the expected patterns are too large together; use fewer or smaller counts in braces" : null;
}
const matches = (e: OutputPattern, answer: string) => !patternProblem(e) && compilePattern(e.pattern, e.flags ?? "i").test(String(answer));

/** Types a checker can correct: a flag's answer is only a hash, so there is nothing to show it. */
export const DISPUTABLE = new Set(["text", "explain", "predict", "speak", "choice", "number", "classify", "order", "output", "bug"]);
export const canDispute = (ex: Exercise, st: ExState) => config.disputes.enabled && DISPUTABLE.has(ex.type)
  && st.attempts.filter((a) => a.verdict !== "pending").length >= config.disputes.afterAttempts && (st.disputes ?? []).length < config.disputes.perExercise;

export function status(ex: Exercise, st: ExState): Status {
  const last = st.attempts.at(-1);
  if (last?.verdict === "correct") return "done";
  if (st.revealed) return "shown";
  if (last?.verdict === "pending") return "pending";
  return st.attempts.length || st.prediction != null || st.hints ? "doing" : "todo";
}

const orderKey = (ex: Exercise, text: string) => createHash("sha256").update(ex.id + "|" + text).digest("hex").slice(0, 8);

/** The question currently in front of the learner: the original, or the follow-up after a miss. */
export function currentQuestion(ex: Exercise, st: ExState): string {
  const last = st.attempts.filter((a) => a.verdict !== "pending").at(-1);
  if (AI_TYPES.has(ex.type) && last && last.verdict !== "correct" && last.followUp) return last.followUp;
  return ex.type === "predict" ? ex.question : ex.prompt;
}

/** A predict exercise offers no hints until the prediction is locked, or a hint would give the prediction away. */
export const hintsOpen = (ex: Exercise, st: ExState) => ex.type !== "predict" || st.prediction != null;

/** What the browser is allowed to see. Answers, rubrics and unrevealed hints stay on the server. */
export function publicView(ex: Exercise, st: ExState) {
  const state = status(ex, st);
  const view: Record<string, any> = {
    id: ex.id, type: ex.type, title: ex.title ?? "Exercise", prompt: ex.prompt, status: state,
    needsConfidence: !NO_CONFIDENCE.has(ex.type),
    hintCount: hintsOpen(ex, st) ? (ex.hints ?? []).length : 0, hints: hintsOpen(ex, st) ? (ex.hints ?? []).slice(0, st.hints) : [],
    attempts: st.attempts, draft: st.draft, question: currentQuestion(ex, st),
    isFollowUp: currentQuestion(ex, st) !== (ex.type === "predict" ? ex.question : ex.prompt),
    disputes: (st.disputes ?? []).map((d) => ({ at: d.at, verdict: d.verdict, reason: d.reason })), fixed: Boolean(ex.fixed),
    canDispute: canDispute(ex, st),
  };
  if (ex.type === "choice") Object.assign(view, { options: ex.options, multiple: Array.isArray(ex.answer) });
  if (ex.type === "number") view.unit = ex.unit ?? "";
  if (ex.type === "classify") Object.assign(view, { categories: ex.categories, items: ex.items.map((i) => i.text) });
  if (ex.type === "order") view.items = ex.items.map((t) => ({ key: orderKey(ex, t), text: t })).sort((a, b) => a.key.localeCompare(b.key));
  if (ex.type === "bug") view.code = ex.code;
  if (ex.type === "predict") {
    view.prediction = st.prediction;
    if (st.prediction != null) view.reveal = ex.reveal;
  }
  if (finished(state)) {
    view.solution = { explanation: ex.explanation ?? "", rubric: AI_TYPES.has(ex.type) ? ex.rubric ?? [] : undefined, answer: answerText(ex) };
  }
  return view;
}

function answerText(ex: Exercise): string | string[] | undefined {
  if (ex.type === "choice") return [ex.answer].flat().map((i: number) => ex.options[i]);
  if (ex.type === "number") return `${ex.answer}${ex.unit ? " " + ex.unit : ""}`;
  if (ex.type === "classify") return ex.items.map((i) => `${i.text}: ${i.answer}`);
  if (ex.type === "order") return ex.items;
  if (ex.type === "bug") return `Line ${[ex.answer].flat().join(" or ")}`;
  if (ex.type === "speak" && ex.say?.length) return ex.say; // model sentences, once it is done
  return undefined;
}

/** Validate the shape of a submitted answer for its exercise type. Returns the cleaned value or throws a message. */
export function cleanAnswer(ex: Exercise, raw: unknown): unknown {
  const fail = (m: string) => { throw new Error(m); };
  switch (ex.type) {
    case "text": case "explain": case "speak": case "predict": case "output": case "flag": {
      if (typeof raw !== "string" || !raw.trim()) fail("Write an answer first");
      if ((raw as string).length > 6000) fail("Keep the answer under 6000 characters");
      return (raw as string).trim();
    }
    case "number":
      if (typeof raw !== "number" || !Number.isFinite(raw)) fail("Enter a number");
      return raw;
    case "bug":
      if (!Number.isInteger(raw) || (raw as number) < 1 || (raw as number) > ex.code.split("\n").length) fail("Pick a line");
      return raw;
    case "choice": {
      const picks = Array.isArray(raw) ? raw : [];
      if (!picks.length || picks.some((p) => !Number.isInteger(p) || p < 0 || p >= ex.options.length)) fail("Pick an option");
      return [...new Set(picks as number[])].sort((a, b) => a - b);
    }
    case "classify": {
      const picks = Array.isArray(raw) ? raw : [];
      if (picks.length !== ex.items.length || picks.some((p) => !ex.categories.includes(p))) fail("Choose a category for every item");
      return picks;
    }
    case "order": {
      const keys = ex.items.map((t: string) => orderKey(ex, t));
      const picks = Array.isArray(raw) ? raw : [];
      if (picks.length !== keys.length || new Set(picks).size !== keys.length || picks.some((p) => !keys.includes(p))) fail("Arrange every item");
      return picks;
    }
  }
  return fail("Unknown exercise type");
}

/** Instant checks for the exercise types that have one right answer. */
export function check(ex: Exercise, answer: any): { verdict: "correct" | "incorrect"; feedback: string; wrong?: number[] } {
  const right = { verdict: "correct" as const, feedback: "Correct." };
  switch (ex.type) {
    case "choice": {
      const want = [ex.answer].flat().sort((a: number, b: number) => a - b);
      return JSON.stringify(want) === JSON.stringify(answer) ? right
        : { verdict: "incorrect", feedback: Array.isArray(ex.answer) ? "Not yet. Check each option on its own: is it true or not?" : "Not yet. Think about what each option would actually change." };
    }
    case "number": {
      if (numberClose(ex, answer)) return right;
      return { verdict: "incorrect", feedback: `Not yet. Your number is too ${answer > ex.answer ? "high" : "low"}. Check the units and each step of the calculation.` };
    }
    case "classify": {
      const wrong = ex.items.map((i, n) => (i.answer === answer[n] ? -1 : n)).filter((n) => n >= 0);
      return wrong.length ? { verdict: "incorrect", feedback: `${ex.items.length - wrong.length} of ${ex.items.length} are right. Look again at the marked ones.`, wrong } : right;
    }
    case "order": {
      const keys = ex.items.map((t: string) => orderKey(ex, t));
      const placed = keys.filter((k: string, n: number) => answer[n] === k).length;
      return placed === keys.length ? right : { verdict: "incorrect", feedback: `${placed} of ${keys.length} items are in the right position.` };
    }
    case "bug":
      return [ex.answer].flat().includes(answer) ? right : { verdict: "incorrect", feedback: "Not that line. Ask of each line: what does it assume, and who controls that?" };
    case "flag": {
      const digest = createHash("sha256").update(String(answer).trim()).digest("hex");
      return digest === String(ex.sha256).toLowerCase() ? right : { verdict: "incorrect", feedback: "That is not the flag." };
    }
    case "output": {
      const missing = (ex.expect ?? []).filter((e) => !matches(e, answer)).map((e) => e.message);
      return missing.length ? { verdict: "incorrect", feedback: "Not yet. " + missing.join(" ") } : right;
    }
  }
  throw new Error("No instant check for " + ex.type);
}
