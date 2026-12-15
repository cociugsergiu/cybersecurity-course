// The shape in which a model writes an exercise (one field per kind of answer), and its conversion to the lesson format.
// Every field is checked. Anything that does not hold together is dropped, so a strange reply can at worst give fewer
// exercises, never one that crashes a check or leaks an answer to the browser.
import { expectProblem, numberProblem, type Exercise } from "../domain/exercises.ts";
import { str, strs } from "../validate.ts";
import { I, list, N, obj, oneOf, S } from "./schema.ts";

/** Kinds that only make sense where the learner works with code or a terminal. */
export const TECHNICAL_TYPES = ["bug", "output"];
export const BONUS_TYPES = ["choice", "number", "classify", "order", "bug", "output", "text", "explain", "predict", "speak"];
/** Kinds that only make sense in a course with a speech language. */
export const SPEECH_TYPES = ["speak"];
const allowed = (technical: boolean, speech: boolean) => BONUS_TYPES.filter((t) => (technical || !TECHNICAL_TYPES.includes(t)) && (speech || !SPEECH_TYPES.includes(t)));

export const exerciseSchema = (technical: boolean, speech = false) => obj({
  type: oneOf(...allowed(technical, speech)), title: S, prompt: S, topic: S, hints: list(S), explanation: S,
  rubric: list(S), context: S, reveal: S, question: S, say: list(S),
  options: list(S), choiceAnswer: list(I), numberAnswer: N, numberWithin: N, unit: S,
  classifyCategories: list(S), classifyItems: list(obj({ text: S, category: S })), orderItems: list(S),
  ...(technical ? { code: S, bugLines: list(I), expect: list(obj({ pattern: S, message: S })) } : {}),
}, ["topic", "hints", "explanation", "rubric", "context", "reveal", "question", "say", "options", "choiceAnswer", "numberAnswer", "numberWithin", "unit", "classifyCategories", "classifyItems", "orderItems", "code", "bugLines", "expect"]);

/** Convert one exercise from the model's shape into the lesson format, or null when it does not hold together. */
export function bonusExercise(raw: any, id: string): Exercise | null {
  const title = str(raw?.title, 120), prompt = str(raw?.prompt, 3000);
  if (!title || !prompt || !BONUS_TYPES.includes(raw.type)) return null;
  // type is one of BONUS_TYPES; each case below adds the fields its type needs.
  const ex: { id: string; type: any; title: string; prompt: string; topic?: string; hints?: string[] } = { id, type: raw.type, title, prompt };
  const topic = str(raw.topic, 200);
  if (topic) ex.topic = topic;
  const hints = strs(raw.hints, 1, 3, 500);
  if (hints) ex.hints = hints;
  const explanation = str(raw.explanation, 2000) ?? "";
  switch (raw.type) {
    case "text": case "explain": {
      const rubric = strs(raw.rubric, 1, 5);
      if (!rubric) return null;
      return { ...ex, rubric, context: str(raw.context, 2000) ?? "" };
    }
    case "speak": {
      const rubric = strs(raw.rubric, 1, 5);
      if (!rubric) return null;
      return { ...ex, rubric, say: strs(raw.say, 1, 5, 300) ?? [], context: str(raw.context, 2000) ?? "" };
    }
    case "predict": {
      const rubric = strs(raw.rubric, 1, 5), reveal = str(raw.reveal, 3000), question = str(raw.question, 1000);
      if (!rubric || !reveal || !question) return null;
      return { ...ex, rubric, reveal, question, context: str(raw.context, 2000) ?? "" };
    }
    case "choice": {
      const options = strs(raw.options, 2, 6);
      const picks = Array.isArray(raw.choiceAnswer) ? [...new Set(raw.choiceAnswer as number[])] : [];
      if (!options || !picks.length || picks.some((i) => !Number.isInteger(i) || i < 0 || i >= options.length)) return null;
      return { ...ex, options, answer: picks.length === 1 ? picks[0] : picks.sort((a, b) => a - b), explanation };
    }
    case "number": {
      const out: Exercise = { ...ex, type: "number", answer: raw.numberAnswer, unit: str(raw.unit, 40) ?? "", explanation };
      if (raw.numberWithin != null) out.within = raw.numberWithin;
      return numberProblem(out) ? null : out;
    }
    case "classify": {
      const categories = strs(raw.classifyCategories, 2, 5, 80);
      const items = Array.isArray(raw.classifyItems) ? raw.classifyItems : [];
      if (!categories || items.length < 2 || items.length > 8) return null;
      const clean = items.map((i: any) => ({ text: str(i?.text, 300), answer: i?.category }));
      if (clean.some((i: any) => !i.text || !categories.includes(i.answer))) return null;
      return { ...ex, categories, items: clean, explanation };
    }
    case "order": {
      const items = strs(raw.orderItems, 3, 7);
      if (!items || new Set(items).size !== items.length) return null;
      return { ...ex, items, explanation };
    }
    case "bug": {
      const code = typeof raw.code === "string" && raw.code.length <= 2000 ? raw.code.replace(/\r/g, "").replace(/\n+$/, "") : "";
      const lines = code.split("\n").length;
      const picks = Array.isArray(raw.bugLines) ? raw.bugLines : [];
      if (!code || lines > 30 || !picks.length || picks.some((n: number) => !Number.isInteger(n) || n < 1 || n > lines)) return null;
      return { ...ex, code, answer: picks.length === 1 ? picks[0] : picks, explanation };
    }
    case "output": {
      const expect = Array.isArray(raw.expect) ? raw.expect : [];
      if (!expect.length || expect.length > 4) return null;
      const clean = expect.map((e: any) => ({ pattern: str(e?.pattern, 200), message: str(e?.message, 300) }));
      // Checked as case-insensitive, as lessons default to, and with the same limits as a lesson file.
      if (clean.some((e: { message: string }) => !e.message) || expectProblem(clean)) return null;
      return { ...ex, expect: clean, explanation };
    }
  }
  return null;
}

/** The part of a writing prompt that explains the fields. */
export const exerciseGuide = (technical: boolean, speech = false) => `Exercise fields by type (fill only those of the type you chose):
- choice: options (2 to 5), choiceAnswer (zero-based indexes of the right options; one index for a single answer), explanation.
- number: numberAnswer, unit, numberWithin (how far off an answer may be and still count, in the same unit; required when numberAnswer is 0, for example 0.01, since a percentage of 0 allows nothing), explanation.
- classify: classifyCategories (2 to 4), classifyItems (3 to 6, each with text and a category copied exactly from classifyCategories), explanation.
- order: orderItems (3 to 6) in the correct order, explanation.
${technical ? `- bug: code (5 to 15 lines), bugLines (one-based line numbers of the flawed line), explanation.
- output: prompt with the exact command to run, expect (1 to 3 case-insensitive regular expressions the pasted output must match, each with a message saying what is missing; plain JavaScript syntax without lookahead, lookbehind, backreferences or named groups), explanation.
` : ""}- text or explain: rubric (2 to 4 ideas a good answer covers), context (background for the grader).
${speech ? `- speak: the learner answers aloud (the app turns speech into text). prompt is a situation to respond to or a question to answer by speaking; say (optional, 1 to 3) are model sentences shown after answering; rubric (2 to 4 points about content and words used, never about accent or pronunciation), context. Use 1 or 2 per lesson where speaking is the skill being practised.
` : ""}- predict: prompt asks what will happen, reveal (the real result), question (asked after the reveal), rubric.
Lengths, in characters, at most: title 80, an option, rubric point or item 220, a hint 300, explanation 1000.
Every exercise: title, prompt (Markdown; separate paragraphs with a blank line), topic (a short noun phrase naming what it tests), hints (2, smallest first; the first must not give the answer away).`;
