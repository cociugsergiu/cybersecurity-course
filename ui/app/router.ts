// Which screen is open. The address after # names it, so the back button and links work as in any page.
import { applyGeometry } from "../components/html.js";
import { stopPolling } from "../components/steps.js";
import { runTickers, typeOut } from "../components/motion.js";
import { placeNav } from "../components/nav.js";
import { arrive, backLink } from "./trail.js";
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
import type { Screen } from "./screen.js";
import { currentCategory, load, state } from "./state.js";
import { wear } from "./theme.js";
import { view } from "./view.js";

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
  wear(state.course?.theme ?? null);
  readingLesson = null; // from here on, scrolling is the page being rebuilt, not the learner reading
  stopPolling();
  if (location.hash === "#today") history.replaceState(null, "", "#progress"); // the page was called Today before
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
  view.innerHTML = html;
  arrive(location.hash || "#progress", view.querySelector("h1")?.getAttribute("title") || view.querySelector("h1")?.textContent?.trim() || "the last page");
  backLink(view);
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
  if (name === "lesson" && lesson) {
    const y = lessonScroll()[arg];
    if (typeof y === "number" && y > 0) scrollTo(0, y);
    readingLesson = arg;
  } else if (cameFrom === "lesson") scrollTo(0, 0); // a page opened from deep inside a lesson starts at its top
}

window.addEventListener("scroll", () => { if (shownSection === "roadmap") roadmapRain(); }, { passive: true });

// Reload from disk on every navigation, so changes your mentor wrote to the files show up at once.
window.addEventListener("hashchange", async () => { await load(); await render(); });
// True while the learner has typed something that a re-render would throw away.
function typing(): boolean {
  return [...view.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea, input[type=text], input[type=number], input[type=date]")]
    .some((el) => el === document.activeElement || el.value !== el.defaultValue);
}

document.addEventListener("visibilitychange", async () => {
  if (document.hidden) return;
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
});
