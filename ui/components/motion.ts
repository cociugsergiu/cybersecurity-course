// Text that moves: scrambled, typed or counted into place. Nothing moves for people who ask for reduced motion.
import { stored, store } from "../app/browser-store.js";

// ---- How much moves ----------------------------------------------------------------------------------------------
// Full or reduced: the system's choice unless the learner picked one in Settings. It belongs to this browser. Reduced
// puts data-motion="reduced" on <html>, which stops every animation in CSS (tokens.css), and motionOK() is false, which
// stops every loop in JS: Hex, the background, the moving text. A system that asks for reduced motion always gets it.
const system = matchMedia("(prefers-reduced-motion: reduce)");
let chosen = stored<string>("motion", "", true); // "", "full" or "reduced"
if (chosen !== "full" && chosen !== "reduced") chosen = "";

export const motionOK = () => !system.matches && chosen !== "reduced";
/** For scrollIntoView and scrollTo: a smooth scroll only when motion is on. */
export const scrollBehavior = (): ScrollBehavior => (motionOK() ? "smooth" : "auto");

const watchers: (() => void)[] = [];
/** Calls fn whenever motion is switched on or off, by the learner or by the system. */
export const onMotionChange = (fn: () => void) => { watchers.push(fn); };
function applyMotion() {
  if (motionOK()) delete document.documentElement.dataset.motion;
  else document.documentElement.dataset.motion = "reduced";
}
applyMotion();
const changed = () => { applyMotion(); watchers.forEach((fn) => fn()); };
system.addEventListener("change", changed);

/** The Motion card in Settings. Not a form: it applies at once and saves nothing on the server. */
const forcedNote = () => (system.matches ? " Your system asks for less motion, so it stays reduced." : "");
export function motionCard(): string {
  const reduced = !motionOK(), forced = system.matches;
  const option = (value: string, title: string, text: string, on: boolean) =>
    `<label class="check"><input type="radio" name="motion" value="${value}" data-motion-choice ${on ? "checked" : ""} ${forced && value === "full" ? "disabled" : ""}> <span><b>${title}</b>. ${text}</span></label>`;
  return `<div class="card" data-motion-card><h2 id="motion-head">Motion</h2>
    <fieldset class="plain" aria-labelledby="motion-head" aria-describedby="motion-note">
    ${option("full", "Full", "Hex moves, the background drifts, texts type and roll into place.", !reduced)}
    ${option("reduced", "Reduced", "Nothing moves or blinks on its own. Everything still works, including the finds.", reduced)}</fieldset>
    <p class="muted" id="motion-note">Applies at once, in this browser.<span data-motion-forced>${forcedNote()}</span></p></div>`;
}
// The card follows a change of the system setting while it is on screen, without a redraw that would move the focus.
onMotionChange(() => {
  document.querySelectorAll<HTMLElement>("[data-motion-card]").forEach((card) => {
    card.querySelectorAll<HTMLInputElement>("[data-motion-choice]").forEach((radio) => {
      radio.checked = (radio.value === "reduced") === !motionOK();
      radio.disabled = system.matches && radio.value === "full";
    });
    const note = card.querySelector("[data-motion-forced]");
    if (note) note.textContent = forcedNote();
  });
});
document.addEventListener("change", (e) => {
  const radio = e.target as HTMLInputElement;
  if (!radio.matches?.("[data-motion-choice]") || !radio.checked) return;
  chooseMotion(radio.value === "reduced");
});
export function chooseMotion(reduced: boolean) {
  chosen = reduced ? "reduced" : "full";
  store("motion", chosen, true);
  changed();
}

// Text that settles into place from random characters, like a split-flap board.
// While a text is animated, the element holds two copies: the real text, visible only to screen readers, and the moving
// one, hidden from them. A screen reader therefore hears the finished text once, never the half-built versions.
// When it is done, the moving copy goes and the real one simply becomes visible: the text node a screen reader already
// read stays the same, so a live region does not announce it a second time.
function stage(el: HTMLElement, final: string): { moving: HTMLElement; done: () => void } {
  const real = document.createElement("span"), moving = document.createElement("span");
  real.className = "sr";
  real.textContent = final;
  moving.setAttribute("aria-hidden", "true");
  el.replaceChildren(real, moving);
  return { moving, done: () => { moving.remove(); real.removeAttribute("class"); } };
}

let glyphs = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&"; // each style brings its own
export const setScrambleGlyphs = (chars: string) => { glyphs = chars; };

export function scramble(el: HTMLElement, chars = glyphs) {
  const final = el.textContent || "";
  if (!motionOK() || !final) return;
  const { moving, done } = stage(el, final);
  let step = 0;
  const total = 26;
  const paint = () => {
    const fixed = Math.floor((step / total) * final.length);
    moving.textContent = [...final].map((c, i) => (i < fixed || c === " " ? c : chars[Math.floor(Math.random() * chars.length)])).join("");
  };
  paint();
  const timer = setInterval(() => {
    step++;
    paint();
    if (step >= total) { clearInterval(timer); done(); }
  }, 38);
}

export function typeOut(el: HTMLElement) {
  const final = el.textContent || "";
  if (!motionOK() || !final) return;
  const { moving, done } = stage(el, final);
  el.classList.add("typing");
  let n = 0;
  const stride = Math.ceil(final.length / 45); // long texts type in bigger bites, so nothing takes much over a second
  const timer = setInterval(() => {
    n += stride;
    moving.textContent = final.slice(0, n);
    if (n >= final.length) { clearInterval(timer); done(); setTimeout(() => el.classList.remove("typing"), 1600); }
  }, 26);
}

export function countUp(el: HTMLElement, from: number, to: number) {
  if (!motionOK() || from >= to) return;
  let n = from;
  el.textContent = String(n);
  const timer = setInterval(() => { el.textContent = String(++n); if (n >= to) clearInterval(timer); }, Math.max(60, 700 / (to - from)));
}

// The ticker: any element marked data-ticker="some-key" rolls like a departure board when its text differs from
// what this browser last showed under that key. A text seen for the first time just appears.
export function runTickers(root: HTMLElement) {
  const seen = stored<Record<string, string>>("ticks", {});
  root.querySelectorAll<HTMLElement>("[data-ticker]").forEach((el) => {
    const key = el.dataset.ticker!, text = el.textContent || "";
    if (Object.hasOwn(seen, key) && seen[key] !== text) {
      scramble(el);
      el.closest("[data-pulse]")?.classList.add("unlocked");
    }
    seen[key] = text;
  });
  store("ticks", seen);
}
