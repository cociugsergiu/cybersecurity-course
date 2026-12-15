// Form fields that guide: cards to pick from, and text fields that say how much they take. Both show what is missing
// right where it is missing, and stop showing it as soon as it is fixed.
import { esc } from "./html.js";
import { scrollBehavior } from "./motion.js";

export type Choice = { value: string; title: string; note?: string };
const optionalMark = (optional?: boolean) => (optional ? ` <span class="muted">(optional)</span>` : "");
const errorLine = (id: string) => `<p class="error fielderror" id="${id}" hidden></p>`;

/** other: adds a "Something else" card with a text field of that many characters. */
export function choices(o: { name: string; label: string; help?: string; options: Choice[]; several?: boolean; optional?: boolean; other?: number }): string {
  const type = o.several ? "checkbox" : "radio", name = esc(o.name);
  const card = (c: Choice, extra = "") => `<label class="choice"><input type="${type}" name="${name}" value="${esc(c.value)}"${extra}><span class="tick" aria-hidden="true"></span><span><b>${esc(c.title)}</b>${c.note ? `<span class="cnote">${esc(c.note)}</span>` : ""}</span></label>`;
  return `<fieldset class="choices" data-name="${name}" ${o.optional ? "" : "data-required"} aria-describedby="${name}-error"><legend>${esc(o.label)}${optionalMark(o.optional)}</legend>
    ${o.help || o.several ? `<p class="help">${esc(o.help ?? "Pick all that apply.")}${o.several && o.help && !/all that apply/.test(o.help) ? " Pick all that apply." : ""}</p>` : ""}
    <div class="choicegrid${o.options.length + (o.other ? 1 : 0) === 4 || o.options.some((c) => c.title.length > 34) ? " even" : ""}">${o.options.map((c) => card(c)).join("")}${o.other ? card({ value: "", title: "Something else", note: "Say it yourself" }, " data-other") : ""}</div>
    ${o.other ? `<div class="othertext">${textField({ name: `${o.name}-other`, label: "Your own answer", min: 2, max: o.other })}</div>` : ""}${errorLine(`${name}-error`)}</fieldset>`;
}

export function textField(o: { name: string; label: string; help?: string; rows?: number; min?: number; max: number; optional?: boolean; placeholder?: string }): string {
  const name = esc(o.name), attrs = `name="${name}" maxlength="${o.max}" data-min="${o.min ?? 0}" aria-describedby="${name}-count ${name}-error" ${o.placeholder ? `placeholder="${esc(o.placeholder)}"` : ""}`;
  return `<div class="field textfield"><label for="f-${name}"><b>${esc(o.label)}</b>${optionalMark(o.optional)}</label>${o.help ? `<span class="help">${esc(o.help)}</span>` : ""}
    ${o.rows ? `<textarea id="f-${name}" rows="${o.rows}" ${attrs}></textarea>` : `<input type="text" id="f-${name}" ${attrs}>`}
    <span class="count" id="${name}-count">${countText(0, o.min ?? 0, o.max)}</span>${errorLine(`${name}-error`)}</div>`;
}
const countText = (n: number, min: number, max: number) => (n < min ? `At least ${min} characters, at most ${max}` : `${n} of ${max} characters`);

const setError = (box: HTMLElement, message: string) => {
  const e = box.querySelector<HTMLElement>(":scope > .fielderror")!;
  e.textContent = message;
  e.hidden = !message;
  box.classList.toggle("invalid", Boolean(message));
  box.querySelector(":scope > input, :scope > textarea")?.setAttribute("aria-invalid", String(Boolean(message)));
};

/** Keeps counters and errors up to date while someone types or picks. */
export function fieldInput(t: HTMLElement) {
  const text = t.closest<HTMLElement>(".textfield"), group = t.closest<HTMLElement>("fieldset.choices");
  if (text && (t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement)) {
    const n = t.value.trim().length, min = Number(t.dataset.min);
    text.querySelector(".count")!.textContent = countText(n, min, t.maxLength);
    text.classList.toggle("full", t.value.length >= t.maxLength);
    if (n >= min) setError(text, "");
  } else if (group && t instanceof HTMLInputElement) {
    setError(group, "");
    if (t.dataset.other != null && t.checked) group.querySelector<HTMLElement>(".othertext input")?.focus();
  }
}

/** What was picked, as one text. A picked "Something else" counts with its own words. */
export function picked(form: HTMLFormElement, name: string): string {
  const group = form.querySelector<HTMLElement>(`fieldset[data-name="${CSS.escape(name)}"]`)!;
  return [...group.querySelectorAll<HTMLInputElement>(".choicegrid input:checked")].map((i) => (i.dataset.other != null ? group.querySelector<HTMLInputElement>(".othertext input")!.value.trim() : i.value)).filter(Boolean).join("; ");
}

/** Marks every field that is not filled in as asked, goes to the first one, and returns a short message, or null. */
export function checkForm(form: HTMLFormElement): string | null {
  const bad: HTMLElement[] = [];
  for (const group of form.querySelectorAll<HTMLElement>("fieldset.choices")) {
    const none = group.dataset.required != null && !group.querySelector(".choicegrid input:checked");
    setError(group, none ? "Pick one to continue." : "");
    if (none) bad.push(group);
  }
  for (const box of form.querySelectorAll<HTMLElement>(".textfield")) {
    const input = box.querySelector<HTMLInputElement>("input,textarea")!, min = Number(input.dataset.min);
    const hidden = box.closest(".othertext") && !box.closest("fieldset")!.querySelector("[data-other]:checked");
    const short = !hidden && input.value.trim().length < min;
    setError(box, short ? `Write at least ${min} characters.` : "");
    if (short) bad.push(box);
  }
  if (!bad.length) return null;
  const first = bad.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
  first.querySelector<HTMLElement>("input,textarea")!.focus({ preventScroll: true });
  first.scrollIntoView({ block: "center", behavior: scrollBehavior() });
  return bad.length === 1 ? "One answer is still missing" : `${bad.length} answers are still missing`;
}
