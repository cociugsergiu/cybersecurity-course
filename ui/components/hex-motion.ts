// Whether Hex moves. He does, unless motion is reduced (by the system or in Settings, motion.ts) or the learner
// switched him off in Settings. The choice belongs to this browser, not to a course.
// Even when he may move, he settles into a still pose a few seconds after the learner last did anything, so nothing
// moves on its own for long (WCAG 2.2.2); moving the pointer, typing, scrolling or a touch wakes him up.
import { store, stored } from "../app/browser-store.js";
import { motionOK, onMotionChange } from "./motion.js";

const SETTLE_MS = 5000;
let off = stored("hex-still", false, true);
let resting = false, lastActive = performance.now(), restTimer = 0;

/** Still for good: switched off, or motion is reduced. He stands by in his first pose and face. */
export const hexStill = () => off || !motionOK();
/** Still for now: he may move, but nobody has done anything for a few seconds. */
export const hexResting = () => resting;
/** Milliseconds since the learner last did anything. */
export const hexIdle = () => performance.now() - lastActive;

const mark = () => document.documentElement.toggleAttribute("data-hex-still", hexStill() || resting); // hex.css stops the loops
mark();
onMotionChange(mark);

function check() {
  const idle = performance.now() - lastActive;
  if (idle < SETTLE_MS) { restTimer = setTimeout(check, SETTLE_MS - idle + 20); return; }
  restTimer = 0;
  resting = true;
  mark();
}
function active() {
  lastActive = performance.now();
  if (!restTimer) restTimer = setTimeout(check, SETTLE_MS);
  if (resting) { resting = false; mark(); }
}
for (const type of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll", "focusin"]) {
  addEventListener(type, active, { passive: true, capture: true });
}
restTimer = setTimeout(check, SETTLE_MS);

export const hexMotionCard = () => `<div class="card"><h2>Hex</h2>
    <label class="check"><input type="checkbox" data-hex-moves ${off ? "" : "checked"}> <span>Let Hex move. Switched off, he stands still, stops reaching for the cursor, and still changes pose with what you do. Either way he settles down a few seconds after you stop.</span></label>
    <p class="muted">Applies at once, in this browser.<span data-hex-reduced>${reducedNote()}</span></p></div>`;
const reducedNote = () => (motionOK() ? "" : " Motion is reduced, so he stands still either way.");
// The note follows a change of the Motion setting (or the system's) while Settings is open.
onMotionChange(() => document.querySelectorAll("[data-hex-reduced]").forEach((note) => { note.textContent = reducedNote(); }));

document.addEventListener("change", (e) => {
  const box = e.target as HTMLInputElement;
  if (!box.matches("[data-hex-moves]")) return;
  off = !box.checked;
  store("hex-still", off, true);
  mark();
});
