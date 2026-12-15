// Clicks, typing and forms, caught once for the whole page and handed to the part they belong to.
import { revealReference, reviewResult } from "../components/review.js";
import { buildBonus } from "../views/bonus.js";
import { openCourse } from "../views/courses.js";
import { call, post } from "./api.js";
import { debounce, exerciseSubmit, lesson, paintExercise } from "./open-lesson.js";
import { refresh } from "./refresh.js";
import { view } from "./view.js";

view.addEventListener("input", (ev) => {
  const t = ev.target as HTMLTextAreaElement;
  if (t.dataset.draft) debounce("d" + t.dataset.draft, () => call("draft", { exercise: t.dataset.draft, text: t.value }));
  if (t.dataset.note && lesson) {
    const session = lesson.session;
    debounce("n" + t.dataset.note, async () => {
      const { error } = await call("note", { session, section: t.dataset.note, text: t.value });
      const mark = t.parentElement?.querySelector(".saved");
      if (mark) mark.textContent = error ? error : "Saved";
    });
  }
});

view.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-hint],[data-move],[data-selfgrade],[data-reveal],[data-bonus-make],[data-open-course]");
  if (!t) return;
  if (t.dataset.bonusMake != null) {
    await buildBonus(t as HTMLButtonElement);
  } else if (t.dataset.openCourse) {
    const error = await openCourse(t.dataset.openCourse);
    if (error) alert(error);
  } else if (t.dataset.reveal) {
    await revealReference(t);
  } else if (t.dataset.hint) {
    (t as HTMLButtonElement).disabled = true;
    const { data } = await call("hint", { exercise: t.dataset.hint });
    if (data?.exercise) paintExercise(data.exercise, true, "hint");
  } else if (t.dataset.move) {
    const li = t.closest("li")!;
    if (t.dataset.move === "up" && li.previousElementSibling) li.parentElement!.insertBefore(li, li.previousElementSibling);
    if (t.dataset.move === "down" && li.nextElementSibling) li.parentElement!.insertBefore(li.nextElementSibling, li);
    t.focus();
  } else if (t.dataset.selfgrade) {
    const form = t.closest("form") as HTMLFormElement;
    form.querySelectorAll<HTMLButtonElement>("[data-selfgrade]").forEach((b) => (b.disabled = true)); // one click, one review
    const { data, error } = await call("review", { gap: t.dataset.review, self: t.dataset.selfgrade });
    if (data) reviewResult(form, data);
    else form.querySelector<HTMLElement>(".error")!.textContent = error || "";
  }
});

view.addEventListener("change", async (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.dataset.task != null) {
    const err = await post("task", { session: t.dataset.session, index: Number(t.dataset.task), done: t.checked });
    if (err) t.checked = !t.checked;
  } else if (t.id === "pace") {
    await post("pace", { pace: Number(t.value) });
    await refresh();
    document.getElementById("pace")?.focus();
  }
});

view.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const form = ev.target as HTMLFormElement;
  if (await exerciseSubmit(form)) return;
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
  const errorBox = form.querySelector(".error") as HTMLElement;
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
  if (button) button.disabled = false;
  if (err) errorBox.textContent = err;
  else { await refresh(); view.focus(); }
});

view.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-gap-toggle],[data-reopen],[data-jump]");
  if (!t) return;
  if (t.dataset.jump) {
    ev.preventDefault();
    document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: "smooth" });
    return;
  }
  if ((t as HTMLButtonElement).disabled) return;
  if (t.dataset.reopen && !confirm("Remove this session from your log? Its notes and quiz score are deleted. Your exercise answers stay.")) return;
  (t as HTMLButtonElement).disabled = true;
  if (t.dataset.gapToggle) await post("gapResolve", { id: t.dataset.gapToggle, resolved: t.dataset.resolved === "1" });
  if (t.dataset.reopen) await post("reopen", { session: t.dataset.reopen });
  await refresh();
});
