// Where you came from. The router notes every page it shows; the page header then offers a way back to the one before.
// Going back takes that page off the trail, so pressing Back again keeps walking back, the way a browser does.
// The trail is kept per tab (sessionStorage), so a reload keeps it and a new tab starts fresh.
// Progress is home: a page with nothing before it on the trail goes back there, and the ~ of every path line leads there.
import { esc } from "../components/html.js";

type Stop = { hash: string; title: string };
const KEY = "course-tracker-trail", MAX = 30;

function read(): { trail: Stop[]; here: Stop | null } {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (v && Array.isArray(v.trail)) return { trail: v.trail.filter((s: any) => typeof s?.hash === "string" && typeof s?.title === "string"), here: v.here ?? null };
  } catch { /* a broken entry: start over */ }
  return { trail: [], here: null };
}
let { trail, here } = read();
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ trail, here })); } catch { /* private mode: the trail lasts until reload */ } };

/** Called by the router once a page is on screen. */
export function arrive(hash: string, title: string) {
  if (here?.hash === hash) { here.title = title; save(); return; } // the same page drawn again, or a reload
  if (trail.at(-1)?.hash === hash) trail.pop(); // back to where we came from
  else if (here) trail.push(here);
  trail = trail.slice(-MAX);
  here = { hash, title };
  save();
}

export const HOME: Stop = { hash: "#progress", title: "Progress" };
const isHome = (hash: string) => hash === HOME.hash || hash === "" || hash === "#";

/** The page to go back to: the one before on the trail, or home. None on home itself with nothing before it. */
export const previous = (): Stop | null => trail.at(-1) ?? (here && !isHome(here.hash) ? HOME : null);

/** Puts the Back link at the start of the page header's path line. */
export function backLink(root: HTMLElement) {
  const prev = previous(), path = root.querySelector(".ph-path");
  if (!path) return;
  const home = path.querySelector(".ph-root");
  if (home && here && !isHome(here.hash)) home.outerHTML = `<a class="ph-root" href="${HOME.hash}" title="Home: Progress" aria-label="Home: Progress">${home.innerHTML}</a>`;
  if (!prev) return;
  path.insertAdjacentHTML("afterbegin", `<a class="ph-back" href="${esc(prev.hash)}" aria-label="Back to ${esc(prev.title)}" title="Back to ${esc(prev.title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>${esc(prev.title)}</span></a>`);
}
