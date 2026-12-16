// What Hex can tell about the learner: the page they are on, whether they are reading or working on an exercise, and
// whether the last answer missed. hex.ts asks; the router and the answer forms report here.

import { GREET_AGAIN_MS } from "./hex-life.js";

/** free: any pose he likes. reading: in a lesson. working: at an exercise, a boss fight, a bonus lab or the warm-up. */
export type Scene = "free" | "reading" | "working";

const MISS_LASTS = 12_000; // how long he stays frustrated, in milliseconds

let page = "", base: Scene = "free", now: Scene = "free", doubt = 0;
let missedUntil = 0, greetings = 0, greetedAt = -Infinity;

/** The router has put a page on screen. Redrawing the same page changes nothing. */
export function hexPage(name: string, arg = "") {
  const key = `${name}/${arg}`;
  if (key === page) return;
  page = key;
  base = now = name === "lesson" ? "reading" : name === "warmup" || (arg && (name === "boss" || name === "bonus")) ? "working" : "free";
  doubt = 0; missedUntil = 0;
  if (name === "progress" && Date.now() - greetedAt > GREET_AGAIN_MS) { greetings++; greetedAt = Date.now(); }
}

/** How an answer went. A miss (wrong, or only partly right) frustrates him; a right answer cheers him up at once. */
export function hexAnswer(right: boolean) { missedUntil = right ? 0 : Date.now() + MISS_LASTS; }
export const missed = () => Date.now() < missedUntil;

/** Goes up when the Progress page opens, if he has not said hello for a while: he does so there first. */
export const greeting = () => greetings;

/** In a lesson, an open exercise that has the focus, or the middle of the window, means working on it. */
function atExercise(): boolean {
  const open = (el: Element | null) => Boolean(el?.closest(".ex, .work")?.querySelector("form[data-form=answer], form[data-form=predict], form[data-form=work]"));
  const main = document.querySelector("main")?.getBoundingClientRect();
  return open(document.activeElement) || Boolean(main && open(document.elementFromPoint(main.left + main.width / 2, innerHeight / 2)));
}
/** Looks again. Scrolling past an exercise is not working on it, so a change counts only when it holds for a moment. */
export function watchScene() {
  if (base !== "reading") return;
  const seen: Scene = atExercise() ? "working" : "reading";
  doubt = seen === now ? 0 : doubt + 1;
  if (doubt >= 3) { now = seen; doubt = 0; }
}
export const scene = () => now;

// Sending a form with a required part left empty is an incomplete answer.
document.addEventListener("invalid", (e) => {
  if ((e.target as HTMLElement).closest("form[data-form=answer], form[data-form=predict], form[data-form=work], form[data-form=review], form[data-form=warmself]")) hexAnswer(false);
}, true);
