// The daily warm-up: a handful of earlier exercises, asked again. Answers here never change the lesson's own record.
import { call, get } from "../app/api.js";
import type { Screen } from "../app/screen.js";
import { openLesson } from "../app/open-lesson.js";
import { view } from "../app/view.js";
import { desc, esc, pill } from "../components/html.js";
import { exerciseSlot, inline, markdown } from "../components/markdown.js";
import { hexAnswer } from "../components/hex-scene.js";
import { micButton } from "../components/speech.js";
import { pageHead } from "../components/page-head.js";

const streakText = (d: any) => d.streak ? `${d.streak} day${d.streak === 1 ? "" : "s"} in a row${d.best > d.streak ? ` · best ${d.best}` : ""}` : d.best ? `Best run: ${d.best} days` : "Start a run today";

export async function viewWarmup(): Promise<Screen> {
  const d = await get("warmup");
  const head = pageHead([["progress", "#progress"], ["warm-up"]], "Warm-up", desc("Five minutes of recall from earlier lessons. A right answer to a topic that is due counts as its review."));
  if (!d) return `${head}<p class="muted">The warm-up is not available.</p>`;
  if (!d.ids.length) return `${head}<div class="card"><h2>Nothing to warm up yet</h2><p class="muted">Finish a lesson first. Its exercises come back here a few days later.</p></div>`;
  const html = `${head}<div class="card row warmstate"><span data-warm-streak>${esc(streakText(d))}</span><span data-warm-done>${d.done ? pill("done", "Done for today") : ""}</span></div>
    <h2 class="sr">Today's questions</h2><div class="stack warmup">${d.exercises.map((e: any) => e.selfCheck ? selfSlot(e) : exerciseSlot(e.id)).join("")}</div>`;
  return { html, mounted: () => openLesson({ session: "warmup", exercises: d.exercises.filter((e: any) => !e.selfCheck) }) };
}

// Like an exercise slot: the card is named by its title, and only the status line under the body is live.
const selfSlot = (e: any) => `<div class="card selfcheck" data-self="${esc(e.id)}" tabindex="-1" role="group" aria-labelledby="self-${esc(e.id)}-title"><div class="exbody" data-self-body>${selfCard(e)}</div><p class="sr" role="status" data-self-say></p></div>`;

/** What the status line says after a step of a self-checked exercise. */
const selfSay = (e: any, graded: boolean) => !graded ? "Here is what a good answer covers. Did you cover these?" : e.verdict === "correct" ? "You had it." : "Not yet: it comes back.";

/** A written exercise: write from memory, then compare with the model points and say honestly whether you had them. */
function selfCard(e: any): string {
  const head = `<p class="label">Check it yourself · from an earlier lesson</p><h3 id="self-${esc(e.id)}-title">${esc(e.title)}</h3><div class="prompt" id="self-${esc(e.id)}-prompt">${markdown(e.prompt)}</div>`;
  if (!e.reference) return `${head}<form data-form="warmself" data-ex="${esc(e.id)}" class="stack">
      <textarea name="answer" rows="4" required placeholder="Answer from memory, in a few sentences" aria-label="Your answer to ${esc(e.title)}" aria-describedby="self-${esc(e.id)}-prompt"></textarea>
      <div class="row"><button type="submit">Show the model points</button>${micButton()}<span class="error" role="alert"></span></div></form>`;
  const ref = e.reference;
  const model = `<div class="reference"><p class="label">What a good answer covers</p><ul>${ref.points.map((p: string) => `<li>${inline(p)}</li>`).join("")}</ul>${ref.say?.length ? `<p class="label">Model sentences</p><ul>${ref.say.map((p: string) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}${ref.explanation ? `<p class="muted">${inline(ref.explanation)}</p>` : ""}</div>`;
  const mine = `<div class="locked"><p class="label">Your answer</p><p class="pre">${esc(e.text)}</p></div>`;
  if (e.verdict === "self") return `${head}${mine}${model}<div class="row"><span>Did you cover these?</span><button type="button" data-warm-self="right" data-ex="${esc(e.id)}">I had it</button><button type="button" class="quiet" data-warm-self="wrong" data-ex="${esc(e.id)}">Not yet</button><span class="error" role="alert"></span></div>`;
  return `${head}${mine}${model}<p>${e.verdict === "correct" ? pill("done", "You had it") : pill("warn", "Not yet: it comes back")}</p>`;
}

async function selfStep(id: string, body: object, errorAt: HTMLElement | null) {
  const { data, error } = await call("warmupAnswer", { exercise: id, ...body });
  if (error) { if (errorAt) errorAt.textContent = error; return; }
  const box = view.querySelector<HTMLElement>(`[data-self="${CSS.escape(id)}"]`);
  if (box) {
    (box.querySelector<HTMLElement>(":scope > [data-self-body]") ?? box).innerHTML = selfCard(data.exercise);
    box.focus({ preventScroll: true });
    const say = box.querySelector<HTMLElement>(":scope > [data-self-say]");
    if (say) { say.textContent = ""; setTimeout(() => (say.textContent = selfSay(data.exercise, "self" in body)), 50); }
  }
  if ("self" in body) hexAnswer(data.exercise.verdict === "correct");
  warmupProgress(data);
}

/** The write step. Returns true when it took the form. */
export async function warmupSubmit(form: HTMLFormElement): Promise<boolean> {
  if (form.dataset.form !== "warmself") return false;
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  button.disabled = true;
  await selfStep(form.dataset.ex!, { answer: String(new FormData(form).get("answer") ?? "") }, form.querySelector(".error"));
  button.disabled = false;
  return true;
}
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-warm-self]");
  if (!b) return;
  b.disabled = true;
  selfStep(b.dataset.ex!, { self: b.dataset.warmSelf }, b.parentElement!.querySelector(".error")).finally(() => { if (b.isConnected) b.disabled = false; });
});

/** After an answer: the run so far, and a word once all of today's are answered. */
export function warmupProgress(data: any) {
  const s = view.querySelector<HTMLElement>("[data-warm-streak]"), done = view.querySelector<HTMLElement>("[data-warm-done]");
  if (s) s.textContent = streakText(data);
  if (done && data.done) done.innerHTML = pill("done", "Done for today");
}

/** The card on Progress. Filled in after the page is up, so Progress never waits for it. */
export const warmupSlot = () => `<div data-warmup-card></div>`;
export async function mountWarmupCard() {
  const box = view.querySelector<HTMLElement>("[data-warmup-card]");
  if (!box) return;
  const d = await get("warmup");
  if (!d || !d.ids.length || !box.isConnected) return;
  box.outerHTML = `<div class="card excard warmcard"><span class="stack"><h2><a class="cardlink" href="#warmup">${d.done ? "Warm-up done" : "Five-minute warm-up"}</a></h2>
    <span class="muted">${d.done ? `${d.right} of ${d.ids.length} right today.` : `${d.ids.length} quick questions from earlier lessons.`} ${esc(streakText(d))}</span></span>${d.done ? pill("done", "Done") : `<span class="go" aria-hidden="true">Start</span>`}</div>`;
}
