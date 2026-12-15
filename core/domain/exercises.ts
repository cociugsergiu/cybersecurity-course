// Exercise engine: reads exercises out of lesson files and checks the answers that have one right solution.
// Written answers are judged in core/ai/assess.ts.
//
// Security notes:
// - Lesson files hold the answers, rubrics and hints. The browser only ever receives publicView(),
//   so checking happens here on the server. A check done in the browser can be read and bypassed.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "../config.ts";

export type Exercise = Record<string, any> & { id: string; type: string };
export type Attempt = Record<string, any>;
export type ExState = { attempts: Attempt[]; hints: number; prediction: string | null; draft: string; revealed?: boolean; covered?: number[]; disputes?: Attempt[] };
export type Status = "todo" | "doing" | "pending" | "done" | "shown";
/** Finished means nothing more to do here: solved, or the solution was shown after repeated misses. */
export const finished = (s: Status) => s === "done" || s === "shown";

export const AI_TYPES = new Set(["text", "explain", "predict", "speak"]);
const TYPES = new Set(["text", "explain", "predict", "speak", "choice", "number", "classify", "order", "output", "bug", "flag"]);
const NO_CONFIDENCE = new Set(["flag", "output"]);
const BLOCK = /^```exercise\n([\s\S]*?)\n```$/gm;

export function emptyState(): ExState {
  return { attempts: [], hints: 0, prediction: null, draft: "" };
}

/** Split a lesson into Markdown (with a marker where each exercise sits) and its exercise definitions. */
export async function loadLesson(courseDir: string, relPath: string): Promise<{ markdown: string; exercises: Exercise[] }> {
  const file = path.resolve(courseDir, relPath);
  if (!file.startsWith(courseDir + path.sep) || path.extname(file) !== ".md") throw new Error("Lesson path is outside the course");
  const source = (await readFile(file, "utf8")).replace(/\r/g, "");
  const exercises: Exercise[] = [];
  const markdown = source.replace(BLOCK, (_all, json) => {
    const ex = JSON.parse(json) as Exercise;
    if (!/^[a-z0-9-]{3,40}$/.test(ex.id ?? "") || !TYPES.has(ex.type)) throw new Error(`Bad exercise in ${relPath}: ${ex.id}`);
    if (exercises.some((e) => e.id === ex.id)) throw new Error(`Duplicate exercise id ${ex.id}`);
    exercises.push(ex);
    return `@@exercise:${ex.id}@@`;
  });
  // A fence that was meant as an exercise but is mistyped would be sent to the browser as a code block, answers included.
  if (/^\s*(```|~~~)\s*exercise/im.test(markdown)) throw new Error(`Malformed exercise block in ${relPath}`);
  return { markdown, exercises };
}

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
  if (ex.type === "classify") Object.assign(view, { categories: ex.categories, items: ex.items.map((i: any) => i.text) });
  if (ex.type === "order") view.items = ex.items.map((t: string) => ({ key: orderKey(ex, t), text: t })).sort((a: any, b: any) => a.key.localeCompare(b.key));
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
  if (ex.type === "classify") return ex.items.map((i: any) => `${i.text}: ${i.answer}`);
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
      const tolerance = Math.abs(ex.answer) * (ex.tolerance ?? 0.02);
      if (Math.abs(answer - ex.answer) <= tolerance) return right;
      return { verdict: "incorrect", feedback: `Not yet. Your number is too ${answer > ex.answer ? "high" : "low"}. Check the units and each step of the calculation.` };
    }
    case "classify": {
      const wrong = ex.items.map((i: any, n: number) => (i.answer === answer[n] ? -1 : n)).filter((n: number) => n >= 0);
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
      const missing = (ex.expect ?? []).filter((e: any) => !new RegExp(e.pattern, e.flags ?? "i").test(answer)).map((e: any) => e.message);
      return missing.length ? { verdict: "incorrect", feedback: "Not yet. " + missing.join(" ") } : right;
    }
  }
  throw new Error("No instant check for " + ex.type);
}
