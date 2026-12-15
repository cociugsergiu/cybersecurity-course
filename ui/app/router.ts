// Which screen is open. The address after # names it, so the back button and links work as in any page.
import { applyGeometry, esc } from "../components/html.js";
import { stopPolling } from "../components/steps.js";
import { runTickers, typeOut } from "../components/motion.js";
import { hexPage } from "../components/hex-scene.js";
import { placeNav } from "../components/nav.js";
import { walkPath } from "./trail.js";
import { fxPageRain } from "../effects/stage.js";
import { background, leaveLesson, lessonBackground } from "../effects/page-background.js";
import { viewBonus, viewBonusLab } from "../views/bonus.js";
import { viewCollection } from "../views/collection.js";
import { viewCourses } from "../views/courses.js";
import { viewCreateForm, viewDraft } from "../views/create.js";
import { viewExercises } from "../views/exercises.js";
import { viewGaps } from "../views/gaps.js";
import { viewGuide } from "../views/guide.js";
import { viewHistory } from "../views/history.js";
import { viewLesson } from "../views/lesson.js";
import { checkFinished } from "../views/lesson-finished.js";
import { viewLessons } from "../views/lessons.js";
import { viewPortfolio } from "../views/portfolio.js";
import { viewSettings } from "../views/settings.js";
import { roadmapRain, viewRoadmap } from "../views/roadmap.js";
import { viewSkills } from "../views/skills.js";
import { viewBoss } from "../views/boss.js";
import { viewWarmup } from "../views/warmup.js";
import { todayEffects, viewToday } from "../views/today.js";
import { get } from "./api.js";
import { stored, store } from "./browser-store.js";
import { closeLesson, lesson, paintExercise } from "./open-lesson.js";
import { undoMove, windowTitle, type Screen } from "./screen.js";
import { currentCategory, load, state } from "./state.js";
import { wear } from "./theme.js";
import { findFocus, flushDrafts, focusKey, focusTitle, mayLeave, restore, restoreDrafts, settled, snapshot, view } from "./view.js";

// What works before there is any course.
const ANYTIME = ["courses", "create", "settings"];

// Every page by its address. A page that needs data first returns a promise. To add one: a view in ui/views/, a line here,
// and a link in the menu (ui/index.html) if it should have one. Optional ones are left out when switched off (state.features).
const views: Record<string, () => string | Screen | Promise<Screen>> = {
  warmup: viewWarmup, skills: viewSkills, collection: viewCollection,
  progress: viewToday, roadmap: viewRoadmap, lessons: viewLessons, exercises: viewExercises,
  gaps: viewGaps, history: viewHistory, portfolio: viewPortfolio, guide: viewGuide, bonus: viewBonus, courses: viewCourses, create: viewCreateForm, settings: viewSettings,
};

let renders = 0;
let shownSection = "";
// The address on screen: null before the first page, "" after a page failed to load (so the next one is new again).
let shownHash: string | null = null;
const here = () => (location.hash === "#today" ? "#progress" : location.hash || "#progress");

// Where you were in each lesson, so that coming back to it lands on the same spot. Kept in this browser only.
let readingLesson: string | null = null; // the lesson on screen, once it has been scrolled into place
let scrollSave = 0;
const lessonScroll = () => stored<Record<string, number>>("scroll", {});
window.addEventListener("scroll", () => {
  if (!readingLesson) return;
  clearTimeout(scrollSave);
  const id = readingLesson, y = Math.round(scrollY);
  scrollSave = setTimeout(() => {
    if (readingLesson !== id) return; // the page changed meanwhile; that scroll belonged to something else
    const all = lessonScroll();
    all[id] = y;
    store("scroll", all);
  }, 200);
}, { passive: true });

export async function render() {
  const turn = ++renders;
  const hash = here(), again = hash === shownHash; // the same page drawn again (a refresh), or a new one
  wear(state.course?.theme ?? null);
  document.documentElement.lang = state.course?.lang || "en"; // the course's own language, so a screen reader picks the right voice (WCAG 3.1.1)
  readingLesson = null; // from here on, scrolling is the page being rebuilt, not the learner reading
  stopPolling();
  if (location.hash === "#today") history.replaceState(history.state, "", "#progress"); // the page was called Today before
  const asked = (location.hash.slice(1) || "progress").split("/"), hasCourse = Boolean(state.course);
  document.body.classList.toggle("nocourse", !hasCourse);
  const [name, arg] = hasCourse || ANYTIME.includes(asked[0]) ? asked : ["create"];
  const off = state.app?.features?.[name] === false; // a page whose feature is switched off in core/config.ts
  const section = name === "lesson" ? "lessons" : name === "boss" && arg ? "boss" : Object.hasOwn(views, name) && !off ? name : "progress";
  const navSection = name === "boss" ? "roadmap" : section === "exercises" ? "lessons" : section === "bonus" || section === "warmup" ? "progress" : section === "history" ? "settings" : section === "portfolio" ? "lessons" : section === "create" ? "courses" : section; // Exercises and Portfolio live on Lessons, bonus labs on Progress, History on Settings
  document.querySelectorAll("nav a").forEach((a) => {
    const on = a.getAttribute("href") === "#" + navSection;
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  closeLesson();
  const screen: Screen = name === "lesson" ? await viewLesson(arg || "") : name === "bonus" && arg ? await viewBonusLab(arg) : name === "boss" && arg ? await viewBoss(arg) : name === "create" && arg ? await viewDraft(arg) : await views[section]();
  if (turn !== renders) return; // a newer navigation started while this lesson was loading
  const { html, mounted } = typeof screen === "string" ? { html: screen, mounted: undefined } : screen;
  const kept = again ? snapshot() : new Map(), focused = again ? focusKey() : null; // taken last, after any wait
  const active = document.activeElement, inside = again && active !== view && view.contains(active); // focus on this page
  view.innerHTML = html;
  const h1 = view.querySelector<HTMLElement>("h1");
  const page = h1?.getAttribute("title") || h1?.textContent || "", top = name === navSection && !arg;
  document.title = windowTitle(page, top ? "" : document.querySelector(`nav a[href="#${navSection}"]`)?.getAttribute("aria-label") ?? "");
  hexPage(["lesson", "boss", "bonus"].includes(name) ? name : section, arg);
  walkPath(view, location.hash || "#progress");
  applyGeometry(view);
  if (name === "lesson") { delete view.dataset.cat; lessonBackground(arg || ""); }
  else if (name === "bonus" && arg) { leaveLesson(); fxPageRain(null); view.dataset.cat = String(currentCategory()); }
  else {
    leaveLesson();
    view.dataset.cat = String(currentCategory()); // every page wears the color of the phase you are in
    if (section === "progress" && hasCourse) todayEffects(); else background();
    if (section === "roadmap") roadmapRain(); else fxPageRain(null);
    const heading = view.querySelector<HTMLElement>("h1");
    if (heading && shownSection !== section) typeOut(heading);
    runTickers(view);
  }
  const cameFrom = shownSection;
  shownSection = name === "lesson" || (name === "bonus" && arg) ? "lesson" : section; // a bonus lab reads like a lesson
  // Opening a lesson tucks the menu away; leaving it brings back whatever the learner chose last.
  mounted?.();
  placeNav();
  // What was typed comes back: drafts kept in this browser, and on a redraw of the same page whatever was not saved.
  restoreDrafts();
  restore(kept);
  const moved = shownHash !== null && !again;
  shownHash = hash;
  numberEntry();
  const y = name === "lesson" && lesson ? lessonScroll()[arg] : undefined, back = typeof y === "number" && y > 0;
  // A new page: focus goes to its heading, so keyboard and screen-reader users start there and hear where they are.
  // A redraw of the same page leaves focus where it was, or puts it back on the copy of what had it; when that is gone,
  // on the title. Focus outside the page (the menu, the chat) is not touched.
  if (moved) focusTitle(back);
  else if (inside) { const copy = findFocus(focused); if (copy) copy.focus({ preventScroll: true }); else focusTitle(true); }
  if (name === "lesson" && lesson) {
    if (back) scrollTo(0, Number(y));
    readingLesson = arg;
  } else if (cameFrom === "lesson") scrollTo(0, 0); // a page opened from deep inside a lesson starts at its top
  settled();
}

// Each history entry of this app carries its place in the list, so that staying on a page (see the hashchange below)
// can step back to it instead of rewriting history. An entry without one was just made by a link: one past the last.
let shownEntry = 0;
const entryOf = (st: unknown) => (st && typeof (st as any).entry === "number" ? (st as any).entry as number : null);
let numbered = false; // false until the first page: that one is entry 0
function numberEntry() {
  let n = entryOf(history.state);
  if (n === null) {
    n = numbered ? shownEntry + 1 : 0;
    const st = history.state && typeof history.state === "object" ? history.state : {};
    history.replaceState({ ...st, entry: n }, "");
  }
  numbered = true;
  shownEntry = n;
}

// Loading a page: the data again, then the page. A failure shows what went wrong and a way to try again, in place of
// the page, instead of leaving the last one standing as if it were current.
let loads = 0;
export async function showPage() {
  const n = ++loads;
  view.setAttribute("aria-busy", "true");
  try { await load(); await render(); }
  catch (e) { if (n === loads) failed(e); }
  finally { if (n === loads) view.removeAttribute("aria-busy"); }
}
/** A redraw from data the page already has (after a save). Failing, it says so in place of the page. */
export async function redraw() {
  try { await render(); } catch (e) { failed(e); }
}

function failed(e: unknown) {
  renders++; // a page still loading must not land on top of this
  stopPolling();
  closeLesson();
  readingLesson = null;
  const moved = shownHash !== null && shownHash !== here();
  shownHash = ""; shownSection = "";
  numberEntry();
  const why = e instanceof Error && e.message ? e.message : "Something went wrong";
  view.innerHTML = `<header class="pagehead"><div class="ph-main"><p class="ph-path"><span>error</span></p><h1 tabindex="-1">This page did not load</h1>
    <div class="ph-sub"><p class="muted">${esc(why)}. Is the server still running?</p></div></div></header>
    <div class="card" role="alert"><p>Nothing you saved is lost. When the app is running again, try once more.</p><div class="row"><button type="button" data-retry>Try again</button></div></div>`;
  document.title = windowTitle("Page did not load");
  placeNav();
  if (moved) focusTitle();
  settled();
}
view.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("[data-retry]")) void showPage(); });

window.addEventListener("scroll", () => { if (shownSection === "roadmap") roadmapRain(); }, { passive: true });

// Reload from disk on every navigation, so changes your mentor wrote to the files show up at once. Leaving a page with
// unsaved text asks first; staying puts the address back without drawing anything. The same address again (the chat
// asks for a redraw that way) keeps what was typed, see render().
let undoing: string | null = null; // the address a cancelled move is stepping back to; its hashchange draws nothing
window.addEventListener("hashchange", () => {
  if (undoing !== null) { const back = undoing === here(); undoing = null; if (back) return; }
  flushDrafts();
  if (shownHash && here() !== shownHash && !mayLeave()) {
    // Undo the move in history itself, so the entries before and after this page stay as they were.
    const step = undoMove(entryOf(history.state), shownEntry);
    if (step === "replace") { history.replaceState(history.state, "", shownHash); return; }
    undoing = shownHash;
    if (step === "back") history.back(); else history.go(step);
    return;
  }
  void showPage();
});
// True while the learner has typed something that a re-render would throw away.
function typing(): boolean {
  return [...view.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea, input[type=text], input[type=number], input[type=date]")]
    .some((el) => el === document.activeElement || el.value !== el.defaultValue);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) comeBack().catch(() => { /* the server is away: the page stays, the next navigation says so */ });
});
async function comeBack() {
  const current = lesson;
  if (!current) {
    if (typing()) return; // refresh on the next navigation instead
    await load();
    if (!lesson && !typing()) await render();
    return;
  }
  // The warm-up and a boss fight are not lessons: nothing outside this page changes them.
  if (current.session === "warmup" || current.session.startsWith("boss:")) return;
  // Inside a lesson, leave what is being typed alone; only refresh answers the mentor has assessed meanwhile.
  await load();
  const bonus = current.session.startsWith("bonus-");
  const data = await get((bonus ? "bonus?id=" : "lesson?session=") + encodeURIComponent(current.session));
  if (!data || lesson !== current) return;
  for (const v of data.exercises) {
    if (current.exercises.get(v.id)?.status === "pending" && v.status !== "pending") paintExercise(v);
  }
  checkFinished();
}
