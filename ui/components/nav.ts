import { stored, store } from "../app/browser-store.js";
import { view } from "../app/view.js";

// The menu is a rail of icons beside the page; the chevron folds it away. The learner's choice is kept in this browser.
const nav = document.querySelector<HTMLElement>("nav")!;
const navToggle = document.querySelector<HTMLButtonElement>(".navtoggle")!;
const narrow = matchMedia("(max-width: 760px)");

// The rail starts level with the page's content: the first block under the page header.
// While the page scrolls it stays in view, never closer than 24px to the top of the window.
export function placeNav() {
  if (narrow.matches) { nav.style.top = ""; return; }
  const start = view.querySelector(".pagehead")?.nextElementSibling ?? view;
  nav.style.top = Math.max(24, Math.round(start.getBoundingClientRect().top)) + "px";
}
let navFrame = 0;
const queueNav = () => { cancelAnimationFrame(navFrame); navFrame = requestAnimationFrame(placeNav); };
window.addEventListener("scroll", queueNav, { passive: true });
window.addEventListener("resize", queueNav);
narrow.addEventListener("change", queueNav);
export function navPref(): boolean {
  return stored<number>("nav-min", 0, true) === 1;
}
export function setNav(min: boolean, remember: boolean) {
  document.documentElement.classList.toggle("navmin", min);
  document.documentElement.classList.toggle("navopened", remember && !min);
  navToggle.setAttribute("aria-expanded", String(!min));
  navToggle.setAttribute("aria-label", min ? "Show menu" : "Hide menu");
  navToggle.querySelector("[data-toggle-tip]")!.textContent = min ? "show menu" : "hide menu";
  if (remember) store("nav-min", min ? 1 : 0, true);
}
navToggle.addEventListener("click", () => setNav(!document.documentElement.classList.contains("navmin"), true));
setNav(navPref(), false);
