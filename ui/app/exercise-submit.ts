// What happens when the learner answers in a lesson, a lab, the warm-up, a review or a fight. Apart from
// open-lesson.ts, since the screens it hands results to (boss, warm-up, review) themselves open lessons.
import { AI_KINDS } from "../components/exercise.js";
import { reviewResult } from "../components/review.js";
import { checkFinished } from "../views/lesson-finished.js";
import { warmupProgress } from "../views/warmup.js";
import { bossAnswer } from "../views/boss.js";
import { call } from "./api.js";
import { cancelSave } from "./autosave.js";
import { exerciseBox as box, lesson, paintExercise, say } from "./open-lesson.js";
import { refresh } from "./refresh.js";
import { cancellable } from "./wait.js";

// A wait on the AI: the button says it, and so does the exercise's status line, since a changed button label is not
// reliably read aloud. The result replaces it in the same line.
function busy(button: HTMLButtonElement, text: string) {
  button.textContent = text;
  const card = button.closest<HTMLElement>(".ex");
  if (card) say(card, text);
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
  cancelSave("d" + form.dataset.ex); // a draft save waiting, or on its way, must not land after the answer
  button.disabled = true;
  errorBox.textContent = "";
  // A wait on the AI can be stopped: what was typed stays, and the button can be pressed again.
  const ai = kind === "dispute" || kind === "review" || (kind === "answer" && AI_KINDS.includes(form.dataset.type || ""));
  const wait = ai ? cancellable(button) : null;
  try {
    let out: { data: any; error: string | null };
    if (kind === "predict") {
      out = await call("answer", { exercise: form.dataset.ex, prediction: String(fd.get("prediction") ?? "") });
    } else if (kind === "answer") {
      if (ai) busy(button, "Assessing… this can take a minute");
      const answer = collect(form, form.dataset.type || "");
      if (lesson?.session.startsWith("boss:")) { // a fight: the answer moves the story on, nothing else is recorded
        const error = await bossAnswer(answer, wait?.signal);
        if (!error) return true;
        out = { data: null, error };
      } else if (lesson?.session === "warmup") { // the warm-up keeps its own record, apart from the lesson's
        out = await call("warmupAnswer", { exercise: form.dataset.ex, answer }, wait?.signal);
        if (!out.error) { paintExercise(out.data.exercise, true); warmupProgress(out.data); return true; }
      } else out = await call("answer", { exercise: form.dataset.ex, answer, confidence: fd.get("confidence") }, wait?.signal);
    } else if (kind === "dispute") {
      busy(button, "Checking… this can take a minute");
      out = await call("dispute", { exercise: form.dataset.ex, objection: String(fd.get("objection") ?? "") }, wait?.signal);
      if (!out.error) { paintExercise(out.data.exercise, true); box(out.data.exercise.id)?.querySelector(".dispute:last-of-type")?.scrollIntoView({ block: "nearest" }); checkFinished(); return true; }
    } else if (kind === "review") {
      button.textContent = "Assessing…";
      out = await call("review", { gap: form.dataset.review, answer: String(fd.get("answer") ?? "") }, wait?.signal);
      if (out.data) return reviewResult(form, out.data), true;
    } else {
      out = await call("hours", { session: form.dataset.session, hours: Number(fd.get("hours")) });
      if (!out.error) { await refresh(); return true; }
    }
    if (out.error) {
      form.closest(".ex")?.querySelector(":scope > [data-ex-say]")?.replaceChildren(); // the wait is over; the error box says why
      errorBox.textContent = out.error;
      button.disabled = false;
      button.textContent = original;
    } else if (out.data.exercise) {
      paintExercise(out.data.exercise, true);
      checkFinished();
    }
    return true;
  } finally {
    wait?.done();
  }
}
