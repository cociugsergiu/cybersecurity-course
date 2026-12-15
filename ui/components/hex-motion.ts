// Whether Hex moves. He does, unless the system asks for reduced motion or the learner switched it off in Settings.
// The choice belongs to this browser, not to a course.
import { store, stored } from "../app/browser-store.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let off = stored("hex-still", false, true);
const mark = () => document.documentElement.toggleAttribute("data-hex-still", off); // hex.css stops the loops
mark();

export const hexStill = () => off || reduced.matches;

export const hexMotionCard = () => `<div class="card"><h2>Hex</h2>
    <label class="check"><input type="checkbox" data-hex-moves ${off ? "" : "checked"}> <span>Let Hex move. Switched off, he stands still, stops reaching for the cursor, and still changes pose with what you do.</span></label>
    <p class="muted">Applies at once, in this browser.${reduced.matches ? " Your system asks for less motion, so he stands still either way." : ""}</p></div>`;

document.addEventListener("change", (e) => {
  const box = e.target as HTMLInputElement;
  if (!box.matches("[data-hex-moves]")) return;
  off = !box.checked;
  store("hex-still", off, true);
  mark();
});
