// The element every screen is drawn into, and what has been typed into it that is not saved yet.
import { store, stored } from "./browser-store.js";
import { differs, trimDrafts, type FieldValue } from "./screen.js";

export const view = document.getElementById("view") as HTMLElement;

// ---- Unsaved input ------------------------------------------------------------------------------------------------
// A field counts as unsaved when it is in a form, differs from what the page drew, and nothing keeps it by itself.
// Kept by themselves: exercise answers, lesson notes and handed-in work (saved as you type), forms kept as drafts in
// this browser (data-keep), and anything marked data-autosave. A field outside a form applies as soon as it changes.
// In an exercise form only writing that is not saved as you type (a prediction) stops the learner leaving: written
// answers save themselves, and a pick or a number is quick to make again. A redraw of the same page still puts back a number typed into one; a pick (an option, a line, how sure
// you are) is left as drawn.
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const FIELDS = "input, textarea, select";
const SELF_SAVED = "[data-draft],[data-work-draft],[data-note],[data-keep],[data-autosave]";
const NOT_TEXT = new Set(["file", "password", "hidden", "submit", "button", "reset", "image"]);
export const LEAVE = "You have unsaved text on this page. Leave anyway?";

const fields = (root: ParentNode = view) => [...root.querySelectorAll<Field>(FIELDS)].filter((el) => !NOT_TEXT.has(el.type));
const isCheck = (el: Field): el is HTMLInputElement => el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio");
const EXERCISE = "form[data-form=answer], form[data-form=predict]";
/** Put back when the same page is drawn again. */
const kept = (el: Field) => Boolean(el.form) && !el.closest(SELF_SAVED) && !((isCheck(el) || el instanceof HTMLSelectElement) && el.closest(EXERCISE));
/** Asked about before leaving the page. */
const counts = (el: Field) => kept(el) && !(el.closest(EXERCISE) && !(el instanceof HTMLTextAreaElement));

function changed(el: Field): boolean {
  if (el instanceof HTMLSelectElement) return differs({ kind: "select", value: el.selectedIndex, def: [...el.options].findIndex((o) => o.defaultSelected) });
  if (isCheck(el)) return differs({ kind: "check", value: el.checked, def: el.defaultChecked });
  return differs({ kind: "text", value: el.value, def: el.defaultValue });
}
const read = (el: Field): FieldValue => (isCheck(el) ? el.checked : el.value);
function put(el: Field, v: FieldValue) {
  if (isCheck(el)) { if (el.checked === Boolean(v)) return; el.checked = Boolean(v); }
  else { if (el.value === String(v)) return; el.value = String(v); }
  // Counters, the cost estimate and the like follow the field. A box or radio gets no input event: that one would
  // also move focus to a "Something else" field.
  el.dispatchEvent(new Event(isCheck(el) || el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

/** Names a field the same way each time its page is drawn: its form, its name, and which one of that name it is. */
function key(el: Field): string {
  const form = el.form;
  const base = (f: Field) => `${f.name || f.id || (f.dataset.item != null ? "item" + f.dataset.item : "")}${isCheck(f) ? "=" + f.value : ""}`;
  const own = base(el), nth = fields(form ?? view).filter((f) => base(f) === own).indexOf(el);
  const where = form ? Object.entries(form.dataset).filter(([k]) => k !== "keep").map(([k, v]) => `${k}=${v}`).sort().join("&") : "";
  return `${where}|${own}|${nth}`;
}

let leaving = false;
/** For a step that leaves the page on purpose (a plan accepted or thrown away): no question this once. */
export const leaveWithoutAsking = () => { leaving = true; };

/** True while something typed on this page would be lost by leaving it. */
export function unsaved(): boolean {
  return !leaving && fields().some((el) => counts(el) && changed(el));
}
/** Asks before throwing typed text away. True when it is fine to leave. */
export const mayLeave = () => !unsaved() || confirm(LEAVE);

/** What has been typed and not saved, so that a redraw of the same page can put it back. */
export function snapshot(): Map<string, FieldValue> {
  const typed = new Map<string, FieldValue>();
  for (const el of fields()) if (kept(el) && changed(el)) typed.set(key(el), read(el));
  return typed;
}
export function restore(typed: Map<string, FieldValue>) {
  if (!typed.size) return;
  for (const el of fields()) {
    if (!kept(el)) continue;
    const k = key(el);
    if (typed.has(k)) put(el, typed.get(k)!);
  }
}
/** A name for the element that has focus, to find its copy after a redraw: a field by its key, the page title, or a
 *  button or link by its id, its first data attribute or its address (and which one of those it is). */
export function focusKey(): string | null {
  const el = document.activeElement as HTMLElement | null;
  if (!el || !view.contains(el) || el === view) return null;
  if (el.matches(FIELDS)) return "f:" + key(el as Field);
  if (el.matches("h1")) return "h1";
  if (el.id) return "#" + el.id;
  const attr = [...el.attributes].find((a) => a.name.startsWith("data-") && a.value) ?? (el.matches("a[href]") ? el.attributes.getNamedItem("href") : null);
  if (!attr) return null;
  const sel = `${el.localName}[${attr.name}="${CSS.escape(attr.value)}"]`;
  return `s:${[...view.querySelectorAll(sel)].indexOf(el)}:${sel}`;
}
export function findFocus(k: string | null): HTMLElement | null {
  if (!k) return null;
  if (k === "h1") return view.querySelector<HTMLElement>("h1");
  if (k.startsWith("#")) return document.getElementById(k.slice(1));
  if (k.startsWith("s:")) {
    const [, n, ...rest] = k.split(":"), all = view.querySelectorAll<HTMLElement>(rest.join(":"));
    return all[Number(n)] ?? all[0] ?? null;
  }
  return fields().find((el) => "f:" + key(el) === k) ?? null;
}
/** Focus on the page's title (or the page itself when it has none), as when a page opens or after a save. */
export function focusTitle(keepScroll = false) {
  const target = view.querySelector<HTMLElement>("h1") ?? view;
  if (target !== view && !target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: keepScroll });
}

// ---- Drafts -------------------------------------------------------------------------------------------------------
// A form with data-keep="name" is saved in this browser as it is filled in, put back whenever it is drawn again, and
// forgotten once it is sent (forgetDraft). Used for the new-course form and the review cards.
type Draft = { at: number; fields: Record<string, FieldValue> };
const DRAFTS = "typed";
const drafts = () => stored<Record<string, Draft>>(DRAFTS, {});
const waiting = new Map<HTMLFormElement, number>();

function saveDraft(form: HTMLFormElement) {
  waiting.delete(form);
  const name = form.dataset.keep;
  if (!name) return;
  const typed: Record<string, FieldValue> = {};
  for (const el of fields(form)) if (changed(el)) typed[key(el)] = read(el);
  const all = drafts();
  if (Object.keys(typed).length) all[name] = { at: Date.now(), fields: typed };
  else delete all[name];
  store(DRAFTS, trimDrafts(all));
}
/** Saves the drafts still waiting for their pause in typing. */
export function flushDrafts() {
  for (const [form, timer] of [...waiting]) { clearTimeout(timer); saveDraft(form); }
}
export function forgetDraft(form: HTMLFormElement) {
  clearTimeout(waiting.get(form));
  waiting.delete(form);
  const name = form.dataset.keep;
  if (!name) return;
  const all = drafts();
  if (!(name in all)) return;
  delete all[name];
  store(DRAFTS, all);
}
/** Puts saved drafts back into the forms just drawn. */
export function restoreDrafts(root: ParentNode = view) {
  const all = drafts();
  for (const form of root.querySelectorAll<HTMLFormElement>("form[data-keep]")) {
    const d = all[form.dataset.keep!];
    if (!d?.fields) continue;
    for (const el of fields(form)) {
      const k = key(el);
      if (Object.hasOwn(d.fields, k)) put(el, d.fields[k]);
    }
  }
}

// ---- Leaving the app with something unsaved -----------------------------------------------------------------------
const guard = (e: BeforeUnloadEvent) => { if (unsaved()) { e.preventDefault(); e.returnValue = ""; } };
let guarded = false;
/** The browser asks before closing or reloading only while something is unsaved (and keeps its fast back cache otherwise). */
export function syncGuard() {
  const on = unsaved();
  if (on === guarded) return;
  guarded = on;
  if (on) addEventListener("beforeunload", guard); else removeEventListener("beforeunload", guard);
}
/** Called once a page is on screen: a new page starts with nothing unsaved. */
export function settled() { leaving = false; syncGuard(); }

function typed(e: Event) {
  const form = (e.target as Field).form;
  if (form?.dataset.keep) {
    clearTimeout(waiting.get(form));
    waiting.set(form, setTimeout(() => saveDraft(form), 300));
  }
  syncGuard();
}
view.addEventListener("input", typed);
view.addEventListener("change", typed);
addEventListener("pagehide", flushDrafts);
