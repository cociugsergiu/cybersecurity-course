// Dresses the page for the open course. Every course wears the one look (styles/tokens.css, effects/terminal.ts); only
// the short lines from its subject that fill the background change from course to course.
import { useScene } from "../effects/stage.js";
import { terminal } from "../effects/terminal.js";

/** Background hues of the first categories, as ordinary color-wheel degrees. */
const HUES = [225, 12, 160, 270, 45, 320];
/** Background hue of the nth category (from 1). */
export const hueOf = (cat: number) => HUES[(Math.max(1, cat) - 1) % HUES.length];

let worn: string | null = null;
export function wear(texture: string[]) {
  const wanted = JSON.stringify(texture);
  if (wanted === worn) return;
  worn = wanted;
  useScene(terminal(texture));
}
