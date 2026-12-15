// Review cards: a gap comes back, is explained from memory, and is judged by the assessor or the learner.
import { call } from "../app/api.js";
import { dueGaps, state } from "../app/state.js";
import { forgetDraft, view } from "../app/view.js";
import { fxRipple } from "../effects/stage.js";
import { esc, pill } from "./html.js";
import { hexAnswer } from "./hex-scene.js";
import { micButton } from "./speech.js";
import { scramble, typeOut } from "./motion.js";

export function reviewResult(form: HTMLFormElement, data: any) {
  const card = form.closest(".review") as HTMLElement;
  if (data.unavailable) {
    form.querySelector<HTMLElement>(".error")!.textContent = "This could not be assessed right now. Use “Check it myself” instead.";
    const b = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
    b.disabled = false; b.textContent = "Check answer";
    b.focus();
    return;
  }
  forgetDraft(form); // judged: the explanation kept while it was being written is no longer needed
  const good = data.verdict === "correct";
  hexAnswer(good);
  const blip = view.querySelector(`[data-blip="${CSS.escape(form.dataset.review || "")}"]`);
  blip?.classList.remove("due");
  if (data.resolved) blip?.classList.add("gone");
  const at = card.getBoundingClientRect();
  fxRipple(at.left + at.width / 2, at.top + at.height / 2, good ? 150 : 35);
  card.innerHTML = `<div class="row">${pill(good ? "done" : "warn", good ? "You have it" : "Not yet")}<span class="muted">${data.resolved ? "Right four times in a row. This gap is closed." : "Next review: " + esc(data.nextReview)}</span></div>${data.feedback ? `<p class="fb">${esc(data.feedback)}</p>` : ""}`;
  // The buttons that were pressed are gone: focus moves to the result, so it is read and the page keeps its place.
  card.tabIndex = -1;
  card.focus({ preventScroll: true });
  card.querySelectorAll<HTMLElement>(".pill, .row .muted").forEach((el) => scramble(el));
  const fb = card.querySelector<HTMLElement>(".fb");
  if (fb) typeOut(fb);
}

/** What the card says before the learner writes: where the gap came from, the original question, and the points
 *  the answer is checked against (the same points the assessor gets). */
function brief(g: any): string {
  const b = state.reviewBriefs?.[g.id];
  if (!b) return "";
  const from = b.session ? `<p class="rfrom">From <a href="#lesson/${esc(b.session)}">${esc(b.lesson)}</a></p>` : "";
  const question = b.lesson ? `<p class="label">The question you missed</p><p class="rq pre">${esc(b.question)}</p>` : "";
  const checks = b.open
    ? `<p class="muted">The exercise is still open in its lesson. Finish it there first; what this answer is checked against shows here once it is done.</p>`
    : `<p class="label">A complete answer covers</p><ul class="checks">${b.checks.map((c: string) => `<li>${esc(c)}</li>`).join("")}</ul>`;
  return `${from}${question}${checks}`;
}

// Each card's explanation is kept in this browser while it is written (data-keep, see app/view.ts), so leaving the
// page and coming back finds it again; it is forgotten once the card is judged.
export function reviewCards(): string {
  const due = dueGaps().sort((a: any, b: any) => Number(Boolean(b.priority)) - Number(Boolean(a.priority))).slice(0, 3);
  if (!due.length) return "";
  return `<div class="card"><h2>Quick review</h2><p class="muted">These topics were shaky earlier. Explain each one from memory, covering every point listed, before you start something new.</p>
    ${due.map((g: any) => `<div class="review">
      <p class="rtopic"><b>${esc(g.topic)}</b> ${g.priority ? pill("warn", "You were certain, and it was wrong") : ""}</p>${brief(g)}
      <form data-form="review" data-review="${esc(g.id)}" data-keep="review:${esc(g.id)}" class="stack">
        <textarea name="answer" rows="3" placeholder="Explain it in your own words, covering each point above" required aria-label="Your explanation of ${esc(g.topic)}"></textarea>
        <div class="reference" aria-live="polite"></div>
        <div class="row"><button type="submit">Check answer</button>
          <button type="button" class="quiet" data-reveal="${esc(g.id)}">Check it myself</button>${micButton()}
          <span class="error" role="alert"></span></div>
      </form></div>`).join("")}</div>`;
}

// Self-grading: the learner writes first, then sees the reference, then says how it went.
export async function revealReference(button: HTMLElement) {
  const form = button.closest("form") as HTMLFormElement;
  const errorBox = form.querySelector<HTMLElement>(".error")!;
  if (!form.querySelector<HTMLTextAreaElement>("textarea")!.value.trim()) { errorBox.textContent = "Write your explanation first, then compare."; return; }
  errorBox.textContent = "";
  (button as HTMLButtonElement).disabled = true;
  const { data, error } = await call("review", { gap: button.dataset.reveal, reveal: true });
  if (error) { (button as HTMLButtonElement).disabled = false; errorBox.textContent = error; button.focus(); return; }
  const r = data.reference;
  form.querySelector<HTMLElement>(".reference")!.innerHTML = `<div class="solution">
    ${r.points.length ? `<p class="label">A complete answer covers</p><ul>${r.points.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${r.explanation ? `<p class="label">Reference</p><p>${esc(r.explanation)}</p>` : ""}
    ${r.points.length || r.explanation ? "" : `<p class="muted">No reference is stored for this gap. Judge it against your notes or the lesson.</p>`}</div>
    <div class="row"><span class="muted">Compared with this, how was your explanation?</span>
      <button type="button" class="quiet" data-selfgrade="good" data-review="${esc(button.dataset.reveal)}">I had it</button>
      <button type="button" class="quiet" data-selfgrade="again" data-review="${esc(button.dataset.reveal)}">Still shaky</button></div>`;
  button.remove();
  // The button pressed is gone; the next step is to say how it went. The reference itself is read out as it appears.
  form.querySelector<HTMLElement>("[data-selfgrade]")?.focus({ preventScroll: true });
}
