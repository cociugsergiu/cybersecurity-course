// The lesson or bonus lab on screen, and how its exercises are painted. What happens when the learner answers is in
// exercise-submit.ts: it needs the screens (boss, warm-up, review), and they need this file, so it lives apart.
import { esc } from "../components/html.js";
import { orderSay, renderExercise, resultSay, sameControl } from "../components/exercise.js";
import { hexAnswer } from "../components/hex-scene.js";
import { scramble, typeOut } from "../components/motion.js";
import { state } from "./state.js";
import { view } from "./view.js";

export type OpenLesson = { session: string; exercises: Map<string, any> };
export let lesson: OpenLesson | null = null;
export const closeLesson = () => { lesson = null; };

/** Shows the exercises of a lesson or lab that has just been put on the page. */
export function openLesson(data: any) {
  lesson = { session: data.session, exercises: new Map(data.exercises.map((e: any) => [e.id, e])) };
  for (const v of data.exercises) paintExercise(v);
}

// focus: after the learner acted, move focus to the exercise so keyboard and screen-reader users land on the result.
export function paintExercise(v: any, focus = false, what: "answer" | "hint" = "answer") {
  const before = lesson?.exercises.get(v.id);
  lesson?.exercises.set(v.id, v);
  const box = document.getElementById("ex-" + v.id);
  if (!box) return;
  const active = document.activeElement as HTMLElement | null;
  const hadFocus = Boolean(active && active !== box && box.contains(active));
  const again = hadFocus ? sameControl(active!, active!.closest("li[data-key]")?.getAttribute("data-key") ?? null) : [];
  // Only the body is repainted. The status line beside it stays, so it is heard when it changes, and only it is heard.
  (box.querySelector<HTMLElement>(":scope > [data-ex-body]") ?? box).innerHTML = renderExercise(v);
  markLanguage(box, v);
  say(box, resultSay(before, v));
  if (!focus) {
    // A result that arrives later must not drop focus to the page: back to the same field, or else to the exercise.
    if (hadFocus) (again.map((sel) => box.querySelector<HTMLElement>(sel)).find(Boolean) ?? box).focus({ preventScroll: true });
    return;
  }
  box.focus({ preventScroll: true });
  if (what === "hint") { const hint = [...box.querySelectorAll<HTMLElement>(".hinttext")].at(-1); if (hint) typeOut(hint); return; } // typed, not scrambled: a long hint must stay readable
  // The new result arrives the way generated text should: the verdict rolls in and the feedback types itself.
  const latest = [...box.querySelectorAll<HTMLElement>(".attempt")].at(-1);
  const rolled = [box.querySelector<HTMLElement>(".exhead .pill"), latest?.querySelector<HTMLElement>(".pill")];
  rolled.forEach((el) => el && scramble(el));
  const fb = latest?.querySelector<HTMLElement>(".fb");
  if (fb) typeOut(fb);
  // A short colored pulse says how the answer went before the text is read.
  const verdict = v.attempts.at(-1)?.verdict;
  box.classList.remove("flash-ok", "flash-miss");
  void box.offsetWidth; // lets the same animation play again
  if (verdict === "correct") { box.classList.add("flash-ok"); hexAnswer(true); }
  else if (verdict === "partly" || verdict === "incorrect") { box.classList.add("flash-miss"); hexAnswer(false); }
}

export const exerciseBox = (id: string) => document.getElementById("ex-" + id);

/** The language spoken answers are in (a BCP 47 tag from course.json), or null when the course has none. */
export const speechLang = (): string | null => {
  const l = state?.course?.speech?.lang;
  return typeof l === "string" && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(l) ? l : null;
};
// A spoken answer is in the course's speech language, not the app's: its field and the answers given before say so,
// so a screen reader reads them with the right voice (WCAG 3.1.2).
function markLanguage(box: HTMLElement, v: any) {
  const lang = speechLang();
  if (!lang || v.type !== "speak") return;
  box.querySelectorAll<HTMLElement>("textarea[name=answer], .attempt .pre").forEach((el) => (el.lang = lang));
}

// Cleared first and filled a moment later, so the same words are heard again when they repeat.
export function say(box: HTMLElement, text: string) {
  const line = box.querySelector<HTMLElement>(":scope > [data-ex-say]");
  if (!line || !text) return;
  line.textContent = "";
  setTimeout(() => (line.textContent = text), 50);
}

// Ordering exercises: after the ↑/↓ handler in events.ts has moved the item, say where it is now. The capture listener
// notes where it was, so an item that cannot move further is reported as already first or last.
let movedFrom = -1;
const orderItem = (e: Event) => (e.target instanceof Element ? e.target.closest("ol.order [data-move]")?.closest("li") : null) ?? null;
const place = (li: Element) => [...li.parentElement!.children].indexOf(li);
document.addEventListener("click", (e) => { const li = orderItem(e); movedFrom = li ? place(li) : -1; }, true);
document.addEventListener("click", (e) => {
  const li = orderItem(e), line = li?.closest("form")?.querySelector<HTMLElement>("[data-order-say]");
  if (!li || !line) return;
  const at = place(li), text = li.querySelector("span")?.textContent ?? "";
  line.textContent = "";
  setTimeout(() => (line.textContent = orderSay(text, at + 1, li.parentElement!.children.length, at !== movedFrom)), 50);
});

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

// Fill the exercise placeholders and add a private notes box at the end of every section.
export function hydrateLesson(data: any) {
  openLesson(data);
  const prose = view.querySelector(".prose");
  if (!prose) return;
  const heads = [...prose.querySelectorAll("h2")];
  const used = new Set<string>();
  heads.forEach((h, i) => {
    // Each section needs its own key: headings can repeat, or contain no plain letters at all.
    let key = slug(h.textContent || "") || `section-${i + 1}`;
    for (let n = 2; used.has(key); n++) key = `${key.replace(/-\d+$/, "")}-${n}`;
    used.add(key);
    const box = document.createElement("details");
    box.className = "notes";
    if (data.notes[key]) box.open = true;
    const title = (h.textContent || "").trim() || `section ${i + 1}`;
    box.innerHTML = `<summary>My notes on this section</summary><textarea data-note="${esc(key)}" rows="4" aria-label="${esc(`My notes on ${title}`)}" placeholder="Private. Your own reasoning, questions, things to remember.">${esc(data.notes[key] || "")}</textarea><span class="saved muted" role="status"></span>`;
    prose.insertBefore(box, heads[i + 1] || null);
  });
}

// Fields that save as you type live in autosave.ts; they are offered from here too, where the lesson is.
export { autosave, cancelSave, debounce } from "./autosave.js";
