// The daily warm-up: a handful of earlier exercises, asked again. Answers here never change the lesson's own record.
import { get } from "../app/api.js";
import type { Screen } from "../app/screen.js";
import { openLesson } from "../app/open-lesson.js";
import { view } from "../app/view.js";
import { desc, esc, pill } from "../components/html.js";
import { pageHead } from "../components/page-head.js";

const streakText = (d: any) => d.streak ? `${d.streak} day${d.streak === 1 ? "" : "s"} in a row${d.best > d.streak ? ` · best ${d.best}` : ""}` : d.best ? `Best run: ${d.best} days` : "Start a run today";

export async function viewWarmup(): Promise<Screen> {
  const d = await get("warmup");
  const head = pageHead([["today", "#today"], ["warm-up"]], "Warm-up", desc("Five minutes of recall from earlier lessons. A right answer to a topic that is due counts as its review."));
  if (!d) return `${head}<p class="muted">The warm-up is not available.</p>`;
  if (!d.ids.length) return `${head}<div class="card"><h2>Nothing to warm up yet</h2><p class="muted">Finish a lesson first. Its exercises come back here a few days later.</p></div>`;
  const html = `${head}<div class="card row warmstate"><span data-warm-streak>${esc(streakText(d))}</span><span data-warm-done>${d.done ? pill("done", "Done for today") : ""}</span></div>
    <div class="stack warmup">${d.exercises.map((e: any) => `<div class="ex card" id="ex-${esc(e.id)}" tabindex="-1" aria-live="polite"></div>`).join("")}</div>`;
  return { html, mounted: () => openLesson({ session: "warmup", exercises: d.exercises }) };
}

/** After an answer: the run so far, and a word once all of today's are answered. */
export function warmupProgress(data: any) {
  const s = view.querySelector<HTMLElement>("[data-warm-streak]"), done = view.querySelector<HTMLElement>("[data-warm-done]");
  if (s) s.textContent = streakText(data);
  if (done && data.done) done.innerHTML = pill("done", "Done for today");
}

/** The card on Today. Filled in after the page is up, so Today never waits for it. */
export const warmupSlot = () => `<div data-warmup-card></div>`;
export async function mountWarmupCard() {
  const box = view.querySelector<HTMLElement>("[data-warmup-card]");
  if (!box) return;
  const d = await get("warmup");
  if (!d || !d.ids.length || !box.isConnected) return;
  box.outerHTML = `<a class="card excard warmcard" href="#warmup"><span class="stack"><h2>${d.done ? "Warm-up done" : "Five-minute warm-up"}</h2>
    <span class="muted">${d.done ? `${d.right} of ${d.ids.length} right today.` : `${d.ids.length} quick questions from earlier lessons.`} ${esc(streakText(d))}</span></span>${d.done ? pill("done", "Done") : `<span class="go">Start</span>`}</a>`;
}
