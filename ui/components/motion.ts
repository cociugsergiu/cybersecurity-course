// Text that moves: scrambled, typed or counted into place. Nothing moves for people who ask for reduced motion.
import { stored, store } from "../app/browser-store.js";

export const motionOK = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;

// Text that settles into place from random characters, like a split-flap board.
// While a text is animated, the element holds two copies: the real text, visible only to screen readers, and the moving
// one, hidden from them. A screen reader therefore hears the finished text once, never the half-built versions.
function stage(el: HTMLElement, final: string): HTMLElement {
  const real = document.createElement("span"), moving = document.createElement("span");
  real.className = "sr";
  real.textContent = final;
  moving.setAttribute("aria-hidden", "true");
  el.replaceChildren(real, moving);
  return moving;
}

let glyphs = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&"; // each style brings its own
export const setScrambleGlyphs = (chars: string) => { glyphs = chars; };

export function scramble(el: HTMLElement, chars = glyphs) {
  const final = el.textContent || "";
  if (!motionOK() || !final) return;
  const moving = stage(el, final);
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
    if (step >= total) { clearInterval(timer); el.textContent = final; }
  }, 38);
}

export function typeOut(el: HTMLElement) {
  const final = el.textContent || "";
  if (!motionOK() || !final) return;
  const moving = stage(el, final);
  el.classList.add("typing");
  let n = 0;
  const stride = Math.ceil(final.length / 45); // long texts type in bigger bites, so nothing takes much over a second
  const timer = setInterval(() => {
    n += stride;
    moving.textContent = final.slice(0, n);
    if (n >= final.length) { clearInterval(timer); el.textContent = final; setTimeout(() => el.classList.remove("typing"), 1600); }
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
