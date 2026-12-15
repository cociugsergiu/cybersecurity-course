// Handing in the work of a build or break session, with its hints and the reviews so far.
import { call, get } from "../app/api.js";
import { aiHelp, chatMentor } from "../app/labels.js";
import { aiReady, isDone } from "../app/state.js";
import { view } from "../app/view.js";
import { autosave, cancelSave } from "../app/open-lesson.js";
import { cancellable, showError } from "../app/wait.js";
import { checkFinished } from "../views/lesson-finished.js";
import { hexAnswer } from "./hex-scene.js";
import { esc, pill } from "./html.js";
import { scrollBehavior } from "./motion.js";

export const workSlot = (session: string) => `<section class="work" data-work="${esc(session)}" tabindex="-1"></section>`;

function attempt(a: any, n: number, last: boolean): string {
  return `<details class="card" ${last ? "open" : ""}><summary>Review ${n + 1} ${pill(a.accepted ? "done" : "warn", a.accepted ? "Accepted" : "Not there yet")}</summary>
    <p>${esc(a.summary)}</p>${a.strengths.length ? `<ul>${a.strengths.map((s: string) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
    <ul class="reviewlist">${a.points.map((p: any) => `<li>${pill(p.met ? "done" : "warn", p.met ? "Met" : "Missing")}<span>${esc(p.text)}<br><span class="muted">${esc(p.note)}</span></span></li>`).join("")}</ul>
    <details><summary class="muted">What you handed in</summary><p class="pre">${esc(a.text)}</p></details></details>`;
}

function paint(box: HTMLElement, w: any) {
  const accepted = w.attempts.some((a: any) => a.accepted), closed = accepted || isDone(w.session);
  box.innerHTML = `<h2>Hand in your work</h2>
    ${w.attempts.map((a: any, i: number) => attempt(a, i, i === w.attempts.length - 1)).join("")}
    ${w.hints.length || (w.hintsLeft && !closed) ? `<div class="hints">${w.hints.map((h: string, i: number) => `<p><span class="label">Hint ${i + 1}</span> ${esc(h)}</p>`).join("")}${w.hintsLeft && !closed ? `<button type="button" class="quiet" data-work-hint>Show a hint (${w.hintsLeft} left)</button>` : ""}</div>` : ""}
    ${closed ? `<p class="muted">${accepted ? "Accepted, and the session is complete." : "This session is logged."}</p>` : `<form class="stack" data-form="work">
      <label class="field">Write or paste what the task asks you to hand in<textarea name="text" rows="10" maxlength="20000" required data-work-draft>${esc(w.draft)}</textarea></label>
      ${w.checkpoint ? `<p class="muted">This is the checkpoint of the phase: do it without help.</p>` : ""}
      <div class="row"><button type="submit" ${aiReady() ? "" : "disabled"}>Hand in for review</button><span class="muted">${aiReady() ? "Your text is saved as you type." : aiHelp()}${chatMentor() ? " Your mentor can review it in chat instead." : ""}</span><span class="error" role="alert"></span></div></form>`}`;
}

export async function mountWork() {
  const box = view.querySelector<HTMLElement>("[data-work]");
  if (!box) return;
  const w = await get("work?session=" + encodeURIComponent(box.dataset.work!));
  if (w) paint(box, w); else box.remove();
}
const box = () => view.querySelector<HTMLElement>("[data-work]")!;

export async function moreHelp(button: HTMLButtonElement) {
  button.disabled = true;
  showError(button, "");
  const at = box(), typed = at.querySelector("textarea")?.value;
  const { data, error } = await call("workHint", { session: at.dataset.work });
  if (!data) { button.disabled = false; showError(button, error); button.focus(); return; }
  paint(at, typed == null ? data : { ...data, draft: typed });
  // The button is drawn again (or gone, with no hints left): focus goes to the hint that just arrived.
  const hint = [...at.querySelectorAll<HTMLElement>(".hints p")].at(-1);
  if (hint) { hint.tabIndex = -1; hint.focus({ preventScroll: true }); }
}
export const saveWorkDraft = (t: HTMLTextAreaElement) => {
  const session = box().dataset.work;
  autosave("work", t, () => call("workDraft", { session, text: t.value }));
};

export async function handIn(form: HTMLFormElement): Promise<string | null> {
  const at = box(), button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  button.textContent = "Being reviewed… this can take a minute";
  cancelSave("work"); // a draft save waiting, or on its way, must not land after the work
  const wait = cancellable(button);
  const { data, error } = await call("workSubmit", { session: at.dataset.work, text: form.querySelector("textarea")!.value }, wait.signal);
  button.textContent = "Hand in for review";
  if (error) { button.disabled = false; wait.done(); return error; } // the text stays in its box, ready to send again
  wait.done();
  if (!at.isConnected) return null;
  paint(at, data.work);
  hexAnswer(Boolean(data.work.attempts.at(-1)?.accepted));
  at.focus({ preventScroll: true });
  at.scrollIntoView({ behavior: scrollBehavior() });
  checkFinished();
  return null;
}
