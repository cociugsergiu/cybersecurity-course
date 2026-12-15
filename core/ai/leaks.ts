// Does a text the AI wrote give away the key of an exercise the learner has not finished? Used to reject replies from the
// dispute checker and the mentor chat, which are told never to state an open answer; this catches the times they do.
// Only keys that can be spotted in text are checked: numbers, right options, bug lines. Values the exercise itself gives
// (numbers in its prompt) are never counted as leaks.
import type { Exercise } from "../domain/exercises.ts";

const numbersIn = (s: string) => [...s.replace(/(\d),(?=\d{3}\b)/g, "$1").matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= Math.max(Math.abs(b) * tol, 1e-9);

/** A short description of what leaked, or null. */
export function keyLeak(ex: Exercise, text: string): string | null {
  const given = String(ex.prompt ?? "") + " " + String(ex.title ?? "");
  if (ex.type === "number" && typeof ex.answer === "number") {
    const tol = Math.max(ex.tolerance ?? 0.02, 0.01);
    if (numbersIn(given).some((n) => near(n, ex.answer, tol))) return null; // the key is in the question itself
    return numbersIn(text).some((n) => near(n, ex.answer, tol)) ? `the value ${ex.answer}` : null;
  }
  if (ex.type === "choice" && Array.isArray(ex.options)) {
    const right = [ex.answer].flat().map((i: number) => String(ex.options[i] ?? "")).filter((o) => o.length >= 4);
    const lower = text.toLowerCase();
    const hit = right.find((o) => lower.includes(o.toLowerCase()) && !given.toLowerCase().includes(o.toLowerCase()));
    return hit ? `the right option "${hit.slice(0, 60)}"` : null;
  }
  if (ex.type === "bug") {
    const lines = [ex.answer].flat().filter((n) => Number.isInteger(n)); // the lesson loader allows nothing else; checked again for corrections
    return lines.some((n: number) => new RegExp(`\\blines?\\s*${String(n).replace(/[^0-9-]/g, "")}\\b`, "i").test(text)) ? "the flawed line" : null;
  }
  return null;
}
