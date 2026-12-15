import { focusTitle, view } from "../app/view.js";

// The menu is a small rail beside the page header that shows only its menu button. Pointing at it, or reaching it with
// the keyboard, opens the icons; moving away closes it again after a short pause. On a touch screen the button opens
// and closes it. On a narrow screen it is a slim bar across the top with the same button, which alone opens the list
// under it (pointing and focus do not); Escape, a tap elsewhere, focus leaving it or following a link close it.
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
narrow.addEventListener("change", () => { nav.classList.remove("open", "shut"); queueNav(); sync(); });

// Tells assistive technology whether the icons are showing, however they were opened.
const sync = () => {
  const open = nav.classList.contains("open") || (!narrow.matches && !nav.classList.contains("shut") && nav.matches(":hover, :focus-within"));
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Menu, open" : "Menu");
};
navToggle.addEventListener("click", () => { nav.classList.remove("shut"); nav.classList.toggle("open"); sync(); });
for (const type of ["pointerenter", "pointerleave", "focusin", "focusout"]) nav.addEventListener(type, () => requestAnimationFrame(sync));
// Closed with Escape, the menu stays closed while focus rests on its button (.shut overrides opening on focus), until
// the pointer comes back, the button is pressed, or focus leaves the menu.
nav.addEventListener("pointerenter", () => nav.classList.remove("shut"));
nav.addEventListener("focusout", (e) => {
  if (nav.contains(e.relatedTarget as Node)) return;
  nav.classList.remove("shut");
  if (narrow.matches && e.relatedTarget) { nav.classList.remove("open"); sync(); } // tabbed out of the open list on a phone
});
// A tap elsewhere, or Escape, closes a menu opened with the button.
document.addEventListener("pointerdown", (e) => { if (!nav.contains(e.target as Node) && nav.classList.contains("open")) { nav.classList.remove("open"); sync(); } });
nav.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (narrow.matches && !nav.classList.contains("open")) return; // nothing to close on a phone
  nav.classList.remove("open");
  if (!narrow.matches) nav.classList.add("shut");
  navToggle.focus();
  sync();
});
// Following a link closes it. Focus stays on the link until the new page has opened; the router then moves it to the
// page's title (a blur here would drop it to the start of the page).
nav.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a");
  if (!a) return;
  nav.classList.remove("open");
  // The page already open: no new page comes, so focus goes to its title here.
  if (a.getAttribute("href") === (location.hash || "#progress")) focusTitle();
  sync();
});
sync();
