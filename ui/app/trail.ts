// The path line at the top of every page ("~ / Roadmap / Session 4") shows where you are and the way you came, and each
// part leads back there. ~ is home, the Progress page. A page in the menu starts the path again from ~; any other page
// (a lesson, the exercises, a warm-up, a boss) is added after the page you opened it from. Going back to a page on the
// path, by its link or the browser's Back, shortens the path to it. Opening a page of the same kind as the one you are on
// (one lesson to the next) takes its place instead of growing the path.
// The path is kept per tab (sessionStorage): a reload keeps it, a new tab starts from the page's own path.
import { crumbLabel, esc } from "../components/html.js";

type Crumb = { hash: string; label: string };
const KEY = "course-tracker-path", MAX = 4, HOME = "#progress";
const MENU = new Set(["#progress", "#lessons", "#roadmap", "#gaps", "#collection", "#courses", "#guide", "#settings", "#skills", "#create"]);
const kind = (hash: string) => hash.split("/")[0];

function read(): { path: Crumb[]; here: Crumb | null } {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null");
    const ok = (c: any) => typeof c?.hash === "string" && typeof c?.label === "string";
    if (v && Array.isArray(v.path)) return { path: v.path.filter(ok), here: ok(v.here) ? v.here : null };
  } catch { /* a broken entry: start over */ }
  return { path: [], here: null };
}
let { path, here } = read();
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ path, here })); } catch { /* private mode: kept until reload */ } };

/** Called by the router once a page is on screen. own: the page's own name; parents: the path the page itself gives. */
function arrive(hash: string, own: string, parents: Crumb[]) {
  if (here?.hash === hash) { here.label = own; save(); return; } // the same page drawn again, or a reload
  if (hash === HOME || MENU.has(hash)) path = [];
  else {
    const at = path.findIndex((c) => c.hash === hash);
    if (at >= 0) path = path.slice(0, at); // back to a page already on the path
    else if (!here) path = parents; // opened straight here: the page's own path
    else if (kind(here.hash) !== kind(hash)) path = here.hash === HOME ? path : [...path, here];
    // same kind as the page before (one lesson to the next): it takes that page's place, the path stays
  }
  path = path.filter((c) => c.hash !== HOME).slice(-MAX);
  here = { hash, label: own };
  save();
}

/** Rewrites the page header's path line from the way the learner came. */
export function walkPath(root: HTMLElement, hash: string) {
  const line = root.querySelector<HTMLElement>(".ph-path");
  if (!line) return;
  const rootMark = line.querySelector(".ph-root")?.innerHTML ?? "~";
  // What the page itself says: its linked parents, and its own name (the parts after them).
  const parents: Crumb[] = [...line.querySelectorAll<HTMLAnchorElement>("a:not(.ph-root)")].map((a) => ({ hash: a.getAttribute("href") || HOME, label: a.textContent || "" }));
  const tail = [...line.querySelectorAll(":scope > span:not(.ph-root)")].map((s) => s.textContent || "").filter(Boolean);
  arrive(hash, tail.join(" / ") || hash.slice(1), parents);
  if (hash === HOME) { line.innerHTML = `<span class="ph-root" aria-current="page">${rootMark}</span>`; return; }
  const short = (label: string) => crumbLabel(label.split(" / ").pop() || label); // in words, also for paths kept from before
  line.innerHTML = `<a class="ph-root" href="${HOME}" title="Home: Progress" aria-label="Home: Progress">${rootMark}</a>`
    + path.map((c) => `<i>/</i><a href="${esc(c.hash)}">${esc(short(c.label))}</a>`).join("")
    + (here?.label ?? "").split(" / ").map((part, i, all) => `<i>/</i><span${i === all.length - 1 ? ' aria-current="page"' : ""}>${esc(crumbLabel(part))}</span>`).join("");
}
