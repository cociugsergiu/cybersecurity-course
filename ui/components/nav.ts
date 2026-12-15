import { view } from "../app/view.js";

// The menu is a small rail beside the page header that shows only its menu button. Pointing at it, or reaching it with
// the keyboard, opens the icons; moving away closes it again after a short pause. On a touch screen the button opens
// and closes it. On a narrow screen it is a bar across the top instead, always open.
const nav = document.querySelector<HTMLElement>("nav")!;
const navToggle = document.querySelector<HTMLButtonElement>(".navtoggle")!;
const narrow = matchMedia("(max-width: 760px)");

// The rail starts level with the top of the page header and stays in view while the page scrolls,
// never closer than 24px to the top of the window.
export function placeNav() {
  if (narrow.matches) { nav.style.top = ""; return; }
  const start = view.querySelector(".pagehead") ?? view;
  nav.style.top = Math.max(24, Math.round(start.getBoundingClientRect().top)) + "px";
}
let navFrame = 0;
const queueNav = () => { cancelAnimationFrame(navFrame); navFrame = requestAnimationFrame(placeNav); };
window.addEventListener("scroll", queueNav, { passive: true });
window.addEventListener("resize", queueNav);
narrow.addEventListener("change", queueNav);

// Tells assistive technology whether the icons are showing, however they were opened.
const sync = () => {
  const open = nav.classList.contains("open") || nav.matches(":hover, :focus-within");
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Menu, open" : "Menu");
};
navToggle.addEventListener("click", () => { nav.classList.toggle("open"); sync(); });
for (const type of ["pointerenter", "pointerleave", "focusin", "focusout"]) nav.addEventListener(type, () => requestAnimationFrame(sync));
// A tap elsewhere, or Escape, closes a menu opened with the button.
document.addEventListener("pointerdown", (e) => { if (!nav.contains(e.target as Node) && nav.classList.contains("open")) { nav.classList.remove("open"); sync(); } });
nav.addEventListener("keydown", (e) => { if (e.key === "Escape") { nav.classList.remove("open"); navToggle.focus(); (document.activeElement as HTMLElement)?.blur(); sync(); } });
// Following a link closes it.
nav.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("a")) { nav.classList.remove("open"); (document.activeElement as HTMLElement)?.blur(); sync(); } });
sync();
