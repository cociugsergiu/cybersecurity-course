// The accessibility extras a learner can switch on: asked once, when the app first opens in a browser, and in Settings
// from then on. Only what would add clutter for everyone else is optional. Keyboard use, labels, focus and contrast are
// always there. Less motion has its own choice (motion.ts); the first question sets both at once.
import { stored, store } from "../app/browser-store.js";
import { chooseMotion, motionOK } from "./motion.js";

let wanted = stored("find-button", false, true);
/** Does a hidden find get a button? Also whenever nothing moves: the background then shows no glint to click. */
export const findButtons = () => wanted || !motionOK();

const watchers: (() => void)[] = [];
/** Calls fn when the learner switches the button on or off. */
export const onFindButtons = (fn: () => void) => { watchers.push(fn); };
function wantButtons(on: boolean) {
  wanted = on;
  store("find-button", on, true);
  watchers.forEach((fn) => fn());
}

/** The Accessibility card in Settings. Like Motion, it applies at once and belongs to this browser. */
export function accessibilityCard(): string {
  return `<div class="card"><h2>Accessibility</h2>
    <label class="check"><input type="checkbox" data-find-buttons aria-describedby="a11y-note" ${wanted ? "checked" : ""}> <span><b>A button for hidden finds</b>. Collect them from the Progress page, without having to spot and click them in the background.</span></label>
    <p class="muted" id="a11y-note">Applies at once, in this browser. With reduced motion the button is always there. Keyboard and screen reader support is always on.</p></div>`;
}
document.addEventListener("change", (e) => {
  const box = e.target as HTMLInputElement;
  if (box.matches?.("[data-find-buttons]")) wantButtons(box.checked);
});

// ---- The first launch ------------------------------------------------------------------------------------------------
// "ask" until it is answered, so a reload in between does not lose the question. A browser that showed the app before
// this question existed is never asked: older versions left a "look" entry behind, which is all that is read of it.
let launch = stored("first-launch", "", true);
if (!launch) {
  launch = Object.keys(stored<object>("look", {}, true)).length ? "done" : "ask";
  store("first-launch", launch, true);
}

/** Asks once, when the app opens for the first time in this browser. Closing it any other way keeps everything off. */
export function askOnFirstLaunch() {
  if (launch !== "ask") return;
  const box = document.createElement("dialog");
  box.className = "card firstlaunch";
  box.setAttribute("aria-labelledby", "fl-head");
  box.innerHTML = `<form method="dialog"><h2 id="fl-head">Welcome to Course Studio</h2>
    <label class="check"><input type="checkbox" name="extras" ${motionOK() ? "" : "checked"}> <span><b>Turn on accessibility features</b>. Nothing moves on its own, and things hidden in the background get a button.</span></label>
    <p class="muted">You can change each of these later in Settings. Keyboard and screen reader support is always on.</p>
    <div class="row"><button type="submit" value="ok">Continue</button></div></form>`;
  box.addEventListener("close", () => {
    if (box.returnValue === "ok" && box.querySelector<HTMLInputElement>("[name=extras]")!.checked) { chooseMotion(true); wantButtons(true); }
    launch = "done";
    store("first-launch", launch, true);
    box.remove();
  });
  document.body.append(box);
  box.showModal();
}
