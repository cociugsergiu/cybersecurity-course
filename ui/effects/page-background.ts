// Which background a page gets, and when. How it looks is the business of the other files in this folder.
//
// A finished lesson keeps the background, with everything in it flashing in random colors. It stays for as long as
// the session is logged as done, but only shows at the top of the page (stage.ts). An unfinished lesson has no
// background at all, so nothing distracts from reading.
import { call } from "../app/api.js";
import { stored, store } from "../app/browser-store.js";
import { find } from "../app/labels.js";
import { lesson } from "../app/open-lesson.js";
import { currentCategory, doneCount, isDone, slots } from "../app/state.js";
import { hueOf } from "../app/theme.js";
import { view } from "../app/view.js";
import { pill } from "../components/html.js";
import { findButtons } from "../components/accessibility.js";
import { findButton, rankLine } from "../components/rank.js";
import { findWaiting, fxBurst, fxFadeOut, fxFinished, fxStop, fxToday, onFindChange, returnFind, takeFind } from "./stage.js";

// Lessons opened in this browser. Until the first one, a new learner gets the flashing background on every page;
// each lesson opened for the first time gets it for three seconds, then it fades and leaves the page to the reading.
const openedLessons = () => stored<string[]>("lessons-opened", []);
function markOpened(id: string): boolean {
  const all = openedLessons();
  if (all.includes(id)) return false;
  store("lessons-opened", [...all, id]);
  return true;
}
const newcomer = () => doneCount() === 0 && !openedLessons().length;

let partyFor = "";
export function lessonBackground(id: string, justFinished = false) {
  const slot = slots.find((s) => s.id === id);
  const first = Boolean(slot?.plan?.lesson) && markOpened(id);
  if (!slot || !isDone(id)) {
    partyFor = "";
    // First visit: three seconds of the flashing background. Later visits: the plain grey one. Either way it fades out.
    // Nothing can be found meanwhile: the first one is never placed sooner than 20 seconds in.
    if (slot) { fxToday(view, doneCount(), slots.length, hueOf(slot.phase.cat), null, first); fxFadeOut(3000); }
    else fxStop();
    return;
  }
  fxToday(view, doneCount(), slots.length, hueOf(slot.phase.cat), null, true);
  const completed = justFinished && partyFor !== id;
  fxFinished(completed);
  if (completed) {
    fxBurst();
    const badge = view.querySelector<HTMLElement>("[data-lesson-state]");
    if (badge) { badge.outerHTML = pill("done", "Lesson complete"); }
  }
  partyFor = id;
}
// A bonus lab is read like a lesson: no finds, and the background fades out after three seconds (flashing on the
// first visit, plain grey after that); once every exercise is finished, it gets a finished lesson's background.
export const leaveLesson = () => { partyFor = ""; };

export function bonusBackground(id: string, complete: boolean, justFinished = false) {
  const first = markOpened(id);
  const hue = hueOf(currentCategory());
  fxToday(view, doneCount(), slots.length, hue, null, complete || first);
  if (complete) { fxFinished(justFinished); if (justFinished) fxBurst(); }
  else fxFadeOut(3000); // the flashing welcome on a first visit, the plain grey background after that
}

// Called after anything that may have finished the open lesson: an answer, or the mentor assessing one.
export function checkLessonFinished() {
  if (lesson && isDone(lesson.session) && partyFor !== lesson.session) lessonBackground(lesson.session, true);
}

// The background, with its ripples and hidden finds. On every screen except an unfinished lesson.
// A newcomer, who has not opened a lesson yet, gets the flashing background of a finished lesson instead.
export function background() {
  const welcome = newcomer();
  fxToday(view, doneCount(), slots.length, hueOf(currentCategory()), welcome ? null : collect, welcome);
}

/** Takes the waiting find, from its glint in the background or its button by the rank badge, and counts it once. */
async function collect() {
  if (!takeFind()) return;
  const hadFocus = Boolean(document.activeElement?.closest("[data-find-slot]"));
  const { error } = await call("flagFound", {});
  if (error) { returnFind(); say(`Could not keep it. ${findButtons() ? "Its button waits by the rank badge." : "Another one will turn up soon."} ${error}`); return; }
  const rank = view.querySelector<HTMLElement>(".rank");
  if (!rank) return;
  const hadLab = Boolean(rank.querySelector(".bonusbtn"));
  rank.outerHTML = rankLine();
  const flags = view.querySelector<HTMLElement>(".rank .flags");
  flags?.classList.add("found");
  if (!hadLab) view.querySelector(".rank .bonusbtn")?.classList.add("fresh"); // a lab was just unlocked
  if (hadFocus) flags?.focus(); // the button is gone: the count that just went up takes the focus
}
// Says politely what happened to a find, for screen readers: a live region that outlives every redraw of the page.
const status = document.createElement("p");
status.className = "sr";
status.setAttribute("role", "status");
document.body.append(status);
function say(text: string) { status.textContent = ""; setTimeout(() => { status.textContent = text; }, 50); }

// The button for a waiting find comes and goes with it, wherever the rank line is on screen.
onFindChange(() => {
  view.querySelectorAll<HTMLElement>("[data-find-slot]").forEach((slot) => { if (!slot.contains(document.activeElement)) slot.innerHTML = findButton(); });
  if (findWaiting() && findButtons() && view.querySelector("[data-find-slot]")) say(`A hidden ${find()} turned up. Its button waits by the rank badge until you collect it.`);
});
document.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest?.("[data-take-find]")) collect(); });
