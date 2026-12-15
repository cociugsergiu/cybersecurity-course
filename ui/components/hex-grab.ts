// Hex and the real cursor. When it comes near he turns to it and reaches; once it is within reach both hands close on
// it and follow it, until it gets away. His sleeves are drawn from shoulder to glove, so they can point anywhere.

import { hexResting, hexStill } from "./hex-motion.js";

/** Distances from his chest, in the artwork's units (320 across his picture), except NEAR, which is in screen pixels. */
const NEAR = 190, REACH = 172, SLIP = 190;
const CHEST = [272, 185], MIDDLE = 260;
/** Each arm: where it starts, its length when relaxed, the glove picture's center and the way it points, in degrees. */
const ARMS = {
  far: { from: [300, 196], length: 92, glove: [355, 145], points: -62, side: 15, elbow: -1 },
  near: { from: [266, 198], length: 92, glove: [299, 185], points: -22, side: -15, elbow: 1 },
};
type Arm = keyof typeof ARMS;

export const armMarkup = (arm: Arm, glove: string) =>
  `<g class="hx-arm-${arm}"><path class="hx-sleeve-line"/><path class="hx-sleeve"/><path class="hx-sleeve-shade"/><path class="hx-cuff"/><g class="hx-glove">${glove}</g></g>`;

let pointer: { x: number; y: number } | null = null;
document.addEventListener("pointermove", (e) => { pointer = e.pointerType === "touch" ? null : { x: e.clientX, y: e.clientY }; }, { passive: true });
document.documentElement.addEventListener("pointerleave", () => { pointer = null; });

/** The cursor in the artwork's units, and how far it is. */
function locate(h: HTMLElement) {
  const at = h.querySelector("svg")?.getScreenCTM();
  if (!pointer || !at) return null;
  const x = (pointer.x - at.e) / at.a, y = (pointer.y - at.f) / at.d;
  const far = Math.hypot(x - CHEST[0], y - CHEST[1]);
  return { x, y, far, pixels: far * at.a, unit: 1 / at.a };
}

// He takes a moment to notice the cursor, and a moment longer to give up, so a cursor passing by does not startle him.
let interest = 0, after = false;
/** Called ten times a second for the launcher: is he after the cursor? */
export function afterCursor(h: HTMLElement): boolean {
  const c = hexStill() || hexResting() ? null : locate(h);
  const close = Boolean(c && c.pixels < (after ? NEAR * 1.15 : NEAR));
  interest = close ? Math.max(1, interest + 1) : Math.min(-1, interest - 1);
  if (interest >= 2) after = true; else if (interest <= -8) after = false;
  return after;
}

let has = false;
export const hasCursor = () => has;

const hands: Record<Arm, number[]> = { far: [355, 145], near: [305, 182] };
let turned = false, running = false;

/** Moves the arms every frame for as long as he is after the cursor. */
export function grab(h: HTMLElement) {
  if (running) return;
  running = true; has = false;
  const frame = (time: number) => {
    const puppet = h.querySelector<SVGGElement>(".hx-chase");
    if (!after) { running = false; has = false; return; }
    const c = locate(h);
    if (puppet && c) {
      has = c.far < (has ? SLIP : REACH);
      puppet.classList.toggle("has-cursor", has);
      // He faces the cursor. Around the middle he keeps the side he is on.
      if (Math.abs(c.x - MIDDLE) > 28) turned = c.x < MIDDLE;
      puppet.querySelector(".hx-turn")?.setAttribute("transform", turned ? `translate(${2 * MIDDLE} 0) scale(-1 1)` : "");
      // The arrow hangs down and to the right of its tip: that is the part to hold.
      const gripX = c.x + 5 * c.unit, x = turned ? 2 * MIDDLE - gripX : gripX, y = c.y + 8 * c.unit;
      for (const arm of ["far", "near"] as Arm[]) {
        const { from, side } = ARMS[arm], dx = x - from[0], dy = y - from[1], d = Math.hypot(dx, dy) || 1;
        // Holding: one hand on each side of it. Reaching: stretched toward it, snatching in turns.
        const stretch = Math.min(d, 104 + 20 * Math.sin(time / 95 + (arm === "far" ? 0 : Math.PI)));
        const goal = has ? [x + side, y + (arm === "far" ? -2 : 4)] : [from[0] + (dx / d) * stretch, from[1] + (dy / d) * stretch];
        const hand = hands[arm], pull = has ? 0.5 : 0.25;
        hand[0] += (goal[0] - hand[0]) * pull; hand[1] += (goal[1] - hand[1]) * pull;
        drawArm(puppet, arm);
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** One sleeve from the shoulder to the wrist, bent at the elbow when the hand is close, and the glove at its end. */
function drawArm(puppet: SVGGElement, arm: Arm) {
  const g = puppet.querySelector(`.hx-arm-${arm}`);
  if (!g) return;
  const { from: [sx, sy], length, glove, points, elbow } = ARMS[arm], [hx, hy] = hands[arm];
  const d = Math.hypot(hx - sx, hy - sy) || 1, nx = -(hy - sy) / d, ny = (hx - sx) / d; // n: square to the arm
  const bend = (14 + Math.sqrt(Math.max(0, length * length - d * d)) * 0.75) * elbow; // the far elbow goes up, the near one down
  const ex = (sx + hx) / 2 + nx * bend, ey = (sy + hy) / 2 + ny * bend;
  const wl = Math.hypot(hx - ex, hy - ey) || 1, ux = (hx - ex) / wl, uy = (hy - ey) / wl;
  const wx = hx - ux * 17, wy = hy - uy * 17, low = ny < 0 ? -8 : 8; // the shade stays on the lower side
  const line = (o: number) => `M${sx + nx * o} ${sy + ny * o}Q${ex + nx * o} ${ey + ny * o} ${wx + nx * o} ${wy + ny * o}`;
  const [outline, sleeve, shade, cuff] = g.querySelectorAll("path");
  outline.setAttribute("d", line(0)); sleeve.setAttribute("d", line(0)); shade.setAttribute("d", line(low));
  cuff.setAttribute("d", `M${wx - ux * 5} ${wy - uy * 5}L${wx + ux * 6} ${wy + uy * 6}`);
  const turn = (Math.atan2(uy, ux) * 180) / Math.PI - points;
  g.querySelector(".hx-glove")!.setAttribute("transform", `translate(${hx} ${hy}) rotate(${turn}) translate(${-glove[0]} ${-glove[1]})`);
}
