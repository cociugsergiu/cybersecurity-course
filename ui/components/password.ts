// A password field: an eye button shows or hides what was typed, and a new password gets a strength bar and the list of
// what makes it strong. Each requirement disappears from the list once it is met, and the bar fills as they are.
// Nothing here leaves the browser.
import { esc } from "./html.js";

const EYE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg>`;

/** What a strong password needs. Checked as it is typed; met ones leave the list. */
export const RULES: { id: string; text: string; ok: (p: string) => boolean }[] = [
  { id: "len", text: "At least 12 characters", ok: (p) => p.length >= 12 },
  { id: "lower", text: "A lowercase letter", ok: (p) => /\p{Ll}/u.test(p) },
  { id: "upper", text: "An uppercase letter", ok: (p) => /\p{Lu}/u.test(p) },
  { id: "digit", text: "A number", ok: (p) => /\d/.test(p) },
  { id: "symbol", text: "A symbol or a space, like ! ? # or a space between words", ok: (p) => /[^\p{L}\d]/u.test(p) },
];
export const strongEnough = (p: string) => RULES.every((r) => r.ok(p));

/** 0 to 1: the share of requirements met, with a little extra for length beyond the minimum. */
function strength(p: string): number {
  if (!p) return 0;
  const met = RULES.filter((r) => r.ok(p)).length / RULES.length;
  return Math.min(1, met * 0.85 + Math.min(0.15, Math.max(0, p.length - 12) * 0.015));
}
const word = (s: number) => (s >= 1 ? "Strong" : s >= 0.75 ? "Good" : s >= 0.45 ? "Fair" : "Weak");

let ids = 0;
/**
 * The field. attrs are extra attributes for the input (data-…, autocomplete). With rules, it shows the strength bar
 * and the requirements under it.
 */
export function passwordField(label: string, attrs: string, rules = false): string {
  const id = `pw-${++ids}`;
  return `<div class="field pw${rules ? " checked" : ""}"><label for="${id}">${esc(label)}</label>
    <span class="pwbox"><input type="password" id="${id}" ${attrs} ${rules ? `data-pwcheck aria-describedby="${id}-rules"` : ""} spellcheck="false">
      <button type="button" class="pweye" data-pweye aria-controls="${id}" aria-pressed="false" aria-label="Show password">${EYE}</button></span>
    ${rules ? `<span class="pwmeter" aria-hidden="true"><span></span></span>
      <span class="pwword muted" aria-live="polite"></span>
      <ul class="pwrules" id="${id}-rules">${RULES.map((r) => `<li data-rule="${r.id}">${esc(r.text)}</li>`).join("")}</ul>` : ""}</div>`;
}

document.addEventListener("click", (e) => {
  const eye = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-pweye]");
  if (!eye) return;
  const input = document.getElementById(eye.getAttribute("aria-controls")!) as HTMLInputElement | null;
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  eye.setAttribute("aria-pressed", String(show));
  eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
  input.focus();
});

document.addEventListener("input", (e) => {
  const input = e.target as HTMLInputElement;
  if (!input.matches?.("[data-pwcheck]")) return;
  const box = input.closest(".pw")!, p = input.value, s = strength(p);
  for (const r of RULES) box.querySelector<HTMLElement>(`[data-rule="${r.id}"]`)!.hidden = r.ok(p);
  const bar = box.querySelector<HTMLElement>(".pwmeter > span")!;
  bar.style.width = `${Math.round(s * 100)}%`;
  box.setAttribute("data-strength", p ? word(s).toLowerCase() : "");
  box.querySelector<HTMLElement>(".pwword")!.textContent = p ? word(s) : "";
});
