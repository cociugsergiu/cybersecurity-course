// The lesson or bonus lab on screen, and what happens when the learner answers in it.
import { esc } from "../components/html.js";
import { AI_KINDS, renderExercise } from "../components/exercise.js";
import { hexAnswer } from "../components/hex-scene.js";
import { scramble, typeOut } from "../components/motion.js";
import { checkFinished } from "../views/lesson-finished.js";
import { reviewResult } from "../components/review.js";
import { warmupProgress } from "../views/warmup.js";
import { bossAnswer } from "../views/boss.js";
import { call } from "./api.js";
import { refresh } from "./refresh.js";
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
  lesson?.exercises.set(v.id, v);
  const box = document.getElementById("ex-" + v.id);
  if (!box) return;
  box.innerHTML = renderExercise(v);
  if (!focus) return;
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

const box = (id: string) => document.getElementById("ex-" + id);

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
    box.innerHTML = `<summary>My notes on this section</summary><textarea data-note="${esc(key)}" rows="4" placeholder="Private. Your own reasoning, questions, things to remember.">${esc(data.notes[key] || "")}</textarea><span class="saved muted"></span>`;
    prose.insertBefore(box, heads[i + 1] || null);
  });
}

const timers = new Map<string, number>();
export function debounce(key: string, fn: () => void) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(fn, 700) as unknown as number);
}

function collect(form: HTMLFormElement, type: string): unknown {
  const fd = new FormData(form);
  switch (type) {
    case "number": return fd.get("answer") === "" ? null : Number(fd.get("answer"));
    case "choice": return fd.getAll("pick").map(Number);
    case "classify": return [...form.querySelectorAll<HTMLSelectElement>("select[data-item]")].map((s) => s.value);
    case "order": return [...form.querySelectorAll<HTMLElement>("li[data-key]")].map((li) => li.dataset.key);
    case "bug": return fd.get("line") ? Number(fd.get("line")) : null;
    default: return String(fd.get("answer") ?? "");
  }
}

// Handles the forms added by the exercise system. Returns true when it took the event.
export async function exerciseSubmit(form: HTMLFormElement): Promise<boolean> {
  const kind = form.dataset.form;
  if (!["answer", "predict", "review", "hours", "dispute"].includes(kind || "")) return false;
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  const errorBox = form.querySelector<HTMLElement>(".error")!;
  const fd = new FormData(form);
  const original = button.textContent;
  clearTimeout(timers.get("d" + form.dataset.ex)); // a draft save still waiting must not land after the answer
  button.disabled = true;
  errorBox.textContent = "";
  let out: { data: any; error: string | null };
  if (kind === "predict") {
    out = await call("answer", { exercise: form.dataset.ex, prediction: String(fd.get("prediction") ?? "") });
  } else if (kind === "answer") {
    if (AI_KINDS.includes(form.dataset.type || "")) button.textContent = "Assessing… this can take a few seconds";
    const answer = collect(form, form.dataset.type || "");
    if (lesson?.session.startsWith("boss:")) { // a fight: the answer moves the story on, nothing else is recorded
      const error = await bossAnswer(answer);
      if (!error) return true;
      out = { data: null, error };
    } else if (lesson?.session === "warmup") { // the warm-up keeps its own record, apart from the lesson's
      out = await call("warmupAnswer", { exercise: form.dataset.ex, answer });
      if (!out.error) { paintExercise(out.data.exercise, true); warmupProgress(out.data); return true; }
    } else out = await call("answer", { exercise: form.dataset.ex, answer, confidence: fd.get("confidence") });
  } else if (kind === "dispute") {
    button.textContent = "Checking… this can take a minute";
    out = await call("dispute", { exercise: form.dataset.ex, objection: String(fd.get("objection") ?? "") });
    if (!out.error) { paintExercise(out.data.exercise, true); box(out.data.exercise.id)?.querySelector(".dispute:last-of-type")?.scrollIntoView({ block: "nearest" }); checkFinished(); return true; }
  } else if (kind === "review") {
    button.textContent = "Assessing…";
    out = await call("review", { gap: form.dataset.review, answer: String(fd.get("answer") ?? "") });
    if (out.data) return reviewResult(form, out.data), true;
    button.textContent = original;
  } else {
    out = await call("hours", { session: form.dataset.session, hours: Number(fd.get("hours")) });
    if (!out.error) { await refresh(); return true; }
  }
  if (out.error) {
    errorBox.textContent = out.error;
    button.disabled = false;
    button.textContent = original;
  } else if (out.data.exercise) {
    paintExercise(out.data.exercise, true);
    checkFinished();
  }
  return true;
}
