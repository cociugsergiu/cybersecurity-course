// Which background a page gets, and when. How it looks is the business of the other files in this folder.
//
// A finished lesson keeps the background, with every character flashing in random colors. It stays for as long as
// the session is logged as done; an unfinished lesson has no background at all, so nothing distracts from reading.
import { call } from "../app/api.js";
import { stored, store } from "../app/browser-store.js";
import { lesson } from "../app/open-lesson.js";
import { currentCategory, doneCount, isDone, slots } from "../app/state.js";
import { view } from "../app/view.js";
import { pill } from "../components/html.js";
import { rankLine } from "../components/rank.js";
import { fxBurst, fxFadeOut, fxStop, fxToday } from "./index.js";

const CAT_HUE: Record<string, number> = { found: 225, attack: 12, defend: 160, career: 270 };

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
    // No flag can be caught meanwhile: the first one is never placed sooner than 20 seconds in.
    if (slot) { fxToday(view, doneCount(), slots.length, CAT_HUE[slot.phase.category] ?? 150, null, first); fxFadeOut(3000); }
    else fxStop();
    return;
  }
  fxToday(view, doneCount(), slots.length, CAT_HUE[slot.phase.category] ?? 150, null, true);
  if (justFinished && partyFor !== id) {
    fxBurst();
    const badge = view.querySelector<HTMLElement>("[data-lesson-state]");
    if (badge) { badge.outerHTML = pill("done", "Lesson complete"); }
  }
  partyFor = id;
}
// A bonus lab is read like a lesson: no flags, and the background fades out after three seconds (flashing on the
// first visit, plain grey after that); once every exercise is finished, the flashing background stays for good.
export const leaveLesson = () => { partyFor = ""; };

export function bonusBackground(id: string, complete: boolean, justFinished = false) {
  const first = markOpened(id);
  const hue = CAT_HUE[currentCategory()] ?? 150;
  fxToday(view, doneCount(), slots.length, hue, null, complete || first);
  if (complete) { if (justFinished) fxBurst(); }
  else fxFadeOut(3000); // the flashing welcome on a first visit, the plain grey background after that
}

// Called after anything that may have finished the open lesson: an answer, or the mentor assessing one.
export function checkLessonFinished() {
  if (lesson && isDone(lesson.session) && partyFor !== lesson.session) lessonBackground(lesson.session, true);
}

// The code background, with its ripples and hidden flags. On every screen except an unfinished lesson.
// A newcomer, who has not opened a lesson yet, gets the flashing background of a finished lesson instead.
export function background() {
  const welcome = newcomer();
  fxToday(view, doneCount(), slots.length, CAT_HUE[currentCategory()] ?? 150, welcome ? null : async () => {
    const { error } = await call("flagFound", {});
    const rank = view.querySelector<HTMLElement>(".rank");
    if (error || !rank) return;
    const hadLab = Boolean(rank.querySelector(".bonusbtn"));
    rank.outerHTML = rankLine();
    view.querySelector(".rank .flags")?.classList.add("found");
    if (!hadLab) view.querySelector(".rank .bonusbtn")?.classList.add("fresh"); // a lab was just unlocked
  }, welcome);
}
