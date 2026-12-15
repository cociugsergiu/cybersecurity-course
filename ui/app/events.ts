// Clicks, typing and forms, caught once for the whole page and handed to the part they belong to.
import { revealReference, reviewResult } from "../components/review.js";
import { warmupSubmit } from "../views/warmup.js";
import { buildBonus } from "../views/bonus.js";
import { moreHelp, saveWorkDraft, handIn } from "../components/work-form.js";
import { writerAction } from "../components/session-writer.js";
import { fieldInput } from "../components/choices.js";
import { scrollBehavior } from "../components/motion.js";
import { createSubmit, draftAction, planCost } from "../views/create.js";
import { exportCourse, importCourse, openCourse, unlockImport } from "../views/courses.js";
import { call, post } from "./api.js";
import { exerciseSubmit } from "./exercise-submit.js";
import { autosave, lesson, paintExercise } from "./open-lesson.js";
import { refresh } from "./refresh.js";
import { load } from "./state.js";
import { findFocus, focusKey, focusTitle, view } from "./view.js";
import { showError } from "./wait.js";

view.addEventListener("input", (ev) => {
  const t = ev.target as HTMLTextAreaElement;
  if (t.dataset.workDraft != null) saveWorkDraft(t);
  // Saved as you type, with a small mark beside the field that says whether it worked (and tries again when not).
  if (t.dataset.draft) { const exercise = t.dataset.draft; autosave("d" + exercise, t, () => call("draft", { exercise, text: t.value })); }
  if (t.dataset.note && lesson) {
    const session = lesson.session, section = t.dataset.note;
    autosave("n" + section, t, () => call("note", { session, section, text: t.value }));
  }
});

view.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-hint],[data-move],[data-selfgrade],[data-reveal],[data-bonus-make],[data-open-course],[data-draft-accept],[data-draft-stop],[data-draft-resume],[data-draft-remove],[data-write-session],[data-stop-session],[data-work-hint],[data-export],[data-unlock-open],[data-allow-today]");
  if (!t) return;
  if (t.dataset.bonusMake != null) {
    await buildBonus(t as HTMLButtonElement);
  } else if (t.dataset.workHint != null) {
    await moreHelp(t as HTMLButtonElement);
  } else if (t.dataset.writeSession != null || t.dataset.stopSession != null) {
    await writerAction(t);
  } else if (t.dataset.draftAccept || t.dataset.draftStop || t.dataset.draftResume || t.dataset.draftRemove) {
    (t as HTMLButtonElement).disabled = true;
    const error = await draftAction(t);
    (t as HTMLButtonElement).disabled = false;
    const box = t.closest(".row")?.querySelector<HTMLElement>(".error");
    if (error && box) box.textContent = error;
  } else if (t.matches("[data-allow-today]")) {
    const err = await post("settings", { allowToday: true });
    const box = t.closest("form")?.querySelector<HTMLElement>(".error");
    if (err && box) box.textContent = err;
    else { await load(); await refresh(); }
  } else if (t.matches("[data-unlock-open]")) {
    (t as HTMLButtonElement).disabled = true;
    const card = t.closest(".transfer"), box = card?.querySelector<HTMLElement>(".error"), busy = card?.querySelector<HTMLElement>("[data-transfer-busy]");
    if (box) box.textContent = "";
    if (busy) busy.textContent = "Opening it…"; // progress goes to the status line; the alert box only ever holds real errors
    const error = await unlockImport();
    (t as HTMLButtonElement).disabled = false;
    if (busy) busy.textContent = "";
    if (box) box.textContent = error ?? "";
  } else if (t.dataset.export) {
    (t as HTMLButtonElement).disabled = true;
    const error = await exportCourse(t.dataset.export);
    (t as HTMLButtonElement).disabled = false;
    const box = t.closest(".transfer")?.querySelector<HTMLElement>(".error");
    if (box) box.textContent = error ?? "";
  } else if (t.dataset.openCourse) {
    showError(t, "");
    const error = await openCourse(t.dataset.openCourse);
    if (error) showError(t, error);
  } else if (t.dataset.reveal) {
    await revealReference(t);
  } else if (t.dataset.hint) {
    (t as HTMLButtonElement).disabled = true;
    showError(t, "");
    const { data, error } = await call("hint", { exercise: t.dataset.hint });
    if (data?.exercise) paintExercise(data.exercise, true, "hint");
    else { (t as HTMLButtonElement).disabled = false; showError(t, error || "No hint came back. Try again."); t.focus(); }
  } else if (t.dataset.move) {
    const li = t.closest("li")!;
    if (t.dataset.move === "up" && li.previousElementSibling) li.parentElement!.insertBefore(li, li.previousElementSibling);
    if (t.dataset.move === "down" && li.nextElementSibling) li.parentElement!.insertBefore(li.nextElementSibling, li);
    t.focus();
  } else if (t.dataset.selfgrade) {
    const form = t.closest("form") as HTMLFormElement;
    const grades = form.querySelectorAll<HTMLButtonElement>("[data-selfgrade]");
    grades.forEach((b) => (b.disabled = true)); // one click, one review
    const { data, error } = await call("review", { gap: t.dataset.review, self: t.dataset.selfgrade });
    if (data) reviewResult(form, data); // focus goes to the result
    else { grades.forEach((b) => (b.disabled = false)); form.querySelector<HTMLElement>(".error")!.textContent = error || ""; t.focus(); }
  }
});

view.addEventListener("input", (ev) => fieldInput(ev.target as HTMLElement)); // counters, and errors that go away once fixed
view.addEventListener("change", async (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.matches("[data-import]")) {
    const card = t.closest(".transfer"), box = card?.querySelector<HTMLElement>(".error"), busy = card?.querySelector<HTMLElement>("[data-transfer-busy]");
    if (box) box.textContent = "";
    if (busy) busy.textContent = "Bringing it in…";
    const error = await importCourse(t);
    if (busy) busy.textContent = "";
    if (box) box.textContent = error ?? "";
    t.value = "";
    return;
  }
  if (t.name === "target" && t.closest("[data-form=course]")) view.querySelector("[data-plan-cost]")!.textContent = planCost(t.value);
});

view.addEventListener("change", async (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.dataset.task != null) {
    showError(t, "");
    const err = await post("task", { session: t.dataset.session, index: Number(t.dataset.task), done: t.checked });
    if (err) { t.checked = !t.checked; showError(t, `Not saved: ${err}`); }
  } else if (t.id === "pace") {
    showError(t, "");
    const err = await post("pace", { pace: Number(t.value) });
    if (err) { showError(t, `Not saved: ${err}`); return; } // the choice stays on screen, so it can be picked again
    await refresh();
    document.getElementById("pace")?.focus();
  }
});

view.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const form = ev.target as HTMLFormElement;
  if (await warmupSubmit(form) || await exerciseSubmit(form)) return;
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const errorBox = form.querySelector(".error:not(.fielderror)") as HTMLElement;
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  if (button?.disabled) return;
  if (button) button.disabled = true; // a double click must not add two entries
  let err: string | null = null;
  if (form.dataset.form === "session") {
    err = await post("session", {
      session: form.dataset.session, date: data.date, hours: Number(data.hours), notes: data.notes,
      quizScore: data.quizScore === "" ? null : Number(data.quizScore), quizTotal: data.quizTotal === "" ? null : Number(data.quizTotal),
    });
  } else if (form.dataset.form === "gapAdd") {
    err = await post("gapAdd", { topic: data.topic, notes: data.notes });
  }
  else if (["course", "draftAnswer", "draftChange"].includes(form.dataset.form ?? "")) {
    const error = await createSubmit(form);
    if (button) button.disabled = false;
    if (error) errorBox.textContent = error;
    return; // these screens redraw themselves
  } else if (form.dataset.form === "work") {
    const error = await handIn(form);
    if (button) button.disabled = false;
    errorBox.textContent = error ?? "";
    return;
  } else if (form.dataset.form === "settings") {
    err = await post("settings", { engine: data.engine, model: data.model, claudeCommand: data.claudeCommand != null, economy: data.economy != null, prepareAhead: data.prepareAhead != null });
    if (!err) await load();
  } else if (form.dataset.form === "budget") {
    err = await post("settings", { monthlyBudget: Number(data.monthlyBudget || 0) });
    if (!err) await load();
  }
  if (button) button.disabled = false;
  if (err) errorBox.textContent = err;
  else { form.reset(); await refresh(); focusTitle(true); } // saved: the redraw must not bring the sent text back as unsaved; focus starts again at the title
});

view.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-gap-toggle],[data-reopen],[data-jump]");
  if (!t) return;
  if (t.dataset.jump) {
    ev.preventDefault();
    document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: scrollBehavior() });
    return;
  }
  if ((t as HTMLButtonElement).disabled) return;
  if (t.dataset.reopen && !confirm("Remove this session from your log? Its notes and quiz score are deleted. Your exercise answers stay.")) return;
  const had = focusKey(); // taken before the button is disabled, which can drop focus
  (t as HTMLButtonElement).disabled = true;
  showError(t, "");
  const err = t.dataset.gapToggle ? await post("gapResolve", { id: t.dataset.gapToggle, resolved: t.dataset.resolved === "1" })
    : await post("reopen", { session: t.dataset.reopen });
  if (err) { (t as HTMLButtonElement).disabled = false; showError(t, err); t.focus(); return; } // nothing changed: the button stays
  await refresh();
  // Focus goes back to the same button (it now says the opposite), or to the title when that button is gone.
  if (had && (!document.activeElement || document.activeElement === document.body)) {
    const copy = findFocus(had);
    if (copy) copy.focus(); else focusTitle(true);
  }
});
