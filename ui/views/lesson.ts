import { get } from "../app/api.js";
import { aiHelp, kindName } from "../app/labels.js";
import { hydrateLesson } from "../app/open-lesson.js";
import type { Screen } from "../app/screen.js";
import { aiReady, isDone, slots } from "../app/state.js";
import { esc, pill } from "../components/html.js";
import { mountWork, workSlot } from "../components/work-form.js";
import { markdown } from "../components/markdown.js";
import { pageHead } from "../components/page-head.js";

export async function viewLesson(id: string): Promise<Screen> {
  const slot = slots.find((s) => s.id === id);
  const missing = (why: string) => `${pageHead([["lessons", "#lessons"], [id]], "Lesson", `<p class="muted">${why} <a href="#lessons">Back to lessons</a></p>`)}`;
  if (!slot?.plan?.lesson) return missing("This lesson has not been written yet.");
  const data = await get("lesson?session=" + encodeURIComponent(id));
  if (!data) return missing("The lesson file could not be read.");
  const how = aiReady()
    ? "Written answers are assessed in a few seconds when you send them."
    : `Written answers are saved when you send them. ${aiHelp()}`;
  const work = slot.plan.kind !== "understand";
  // The lesson's own first heading is its title, which the page header already shows.
  const body = String(data.markdown).replace(/^\s*# [^\n]*\n/, "");
  const sub = `<p class="row"><span class="muted">Phase ${slot.phase.n}, session ${slot.k} · ${esc(kindName(slot.plan.kind) || "Session")}</span>${isDone(id) ? pill("done", "Lesson complete") : `<span data-lesson-state></span>`}</p>`;
  const html = `${pageHead([["lessons", "#lessons"], [`phase-${slot.phase.n}`], [`session-${slot.k}`]], slot.plan.title, sub)}<article class="sheet">
    <p class="muted">${work ? "Do the task yourself first, then hand in your work at the bottom of this page." : `Answer the exercises right here. ${how}`} Your answers and notes are private.</p>
    <div class="prose">${markdown(body)}</div>${work ? workSlot(id) : ""}</article>`;
  return { html, mounted: () => { hydrateLesson(data); mountWork(); } };
}
