// Exercise engine: reads exercises out of lesson files and checks the answers that have one right solution.
// Written answers are judged in core/ai/assess.ts.
//
// Security notes:
// - Lesson files hold the answers, rubrics and hints. The browser only ever receives publicView(),
//   so checking happens here on the server. A check done in the browser can be read and bypassed.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { config } from "../config.ts";
import { inside } from "../paths.ts";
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
  | (Base & { type: "number"; answer: number; tolerance?: number; unit?: string })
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
/** The smallest difference a number answer may have, so an answer of 0 still accepts rounding noise. */
export const MIN_TOLERANCE = 1e-6;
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
    if (ex.type === "output" && !(Array.isArray(ex.expect ?? []) && (ex.expect ?? []).every(pattern))) throw new Error(`An expected pattern of ${ex.id} is not usable`);
    exercises.push(ex);
    return `@@exercise:${ex.id}@@`;
  });
  // A fence that was meant as an exercise but is mistyped would be sent to the browser as a code block, answers included.
  if (/^\s*(```|~~~)\s*exercise/im.test(markdown)) throw new Error(`Malformed exercise block in ${relPath}`);
  return { markdown, exercises };
}

// Output patterns come from lesson files, which can come from someone else, and a short pattern such as ^(\w+\s?)*$ can
// backtrack for minutes on an ordinary answer. So a pattern must be short, compile and repeat no group that itself repeats
// (caught when the lesson loads), and every match runs under a hard time limit: a match that takes too long is not met.
// Residual risk: other slow shapes ((a|ab)*, overlapping alternatives) pass the load check; the time limit bounds them.
const MAX_PATTERN = 300, MATCH_MS = 50;
/** Whether a repeated group repeats something inside it, like (x+)+ or (a(b*))*: the shape of most catastrophic patterns. */
export function nestedRepeat(source: string): boolean {
  let s = source.replace(/\\./g, "\u0001").replace(/\[[^\]]*\]/g, "\u0001"); // escapes and character classes are one plain item
  const repeats = /[*+]|\{\d*,\d*\}|\{\d{2,}\}/;
  for (let m; (m = /\(([^()]*)\)([*+{]?)/.exec(s)); ) {
    const inner = repeats.test(m[1]) || m[1].includes("\u0002"); // \u0002 marks a group already found to repeat
    if (inner && m[2]) return true;
    s = s.slice(0, m.index) + (inner ? "\u0002" : "\u0001") + s.slice(m.index + m[0].length - m[2].length);
  }
  return false;
}
const pattern = (e: any) => { // e comes straight from a lesson file, so anything is possible
  if (typeof e?.pattern !== "string" || e.pattern.length > MAX_PATTERN || (e.flags != null && (typeof e.flags !== "string" || !/^[imsu]{0,4}$/.test(e.flags)))) return false;
  try { new RegExp(e.pattern, e.flags ?? "i"); } catch { return false; }
  return !nestedRepeat(e.pattern);
};
const sandbox = vm.createContext({}), test = new vm.Script("new RegExp(p, f).test(s)");
const matches = (e: OutputPattern, answer: string) => {
  if (!pattern(e)) return false;
  Object.assign(sandbox, { p: e.pattern, f: e.flags ?? "i", s: String(answer) });
  try { return test.runInContext(sandbox, { timeout: MATCH_MS }) === true; } catch { return false; } // a timeout ends a runaway match
};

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
      // Relative to the answer, with an absolute floor: an answer of 0 would otherwise need an exact match.
      const tolerance = Math.max(Math.abs(ex.answer) * (ex.tolerance ?? 0.02), MIN_TOLERANCE);
      if (Math.abs(answer - ex.answer) <= tolerance) return right;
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
