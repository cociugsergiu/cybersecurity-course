// What makes Hex seem alive instead of playing one loop over and over. Only the rules: hex.ts plays them.
//
// - He greets you when the app opens, and again on Progress only after a while. He waves twice at most, then puts his
//   arm down for as long as he keeps that pose.
// - Left alone he does one thing for a while, each for its own length of time, and does not go back to either of the
//   last two. Work comes up more often than a nap or a sulk, and neither of those ever follows a hello.
// - In a pose that lasts he fidgets now and then (a hop, a lean, a stretch) and his pace drifts a little.
// - Faces are never held for exactly the same time twice.
// - After a minute without you he dozes off, and wakes up with a wave.
// No imports, so tests can run it as it is.

export type Pose = "hello" | "sleep" | "think" | "hack" | "read" | "chase" | "grumpy";

/** Seconds, unless the name says otherwise. */
export const GREET_AGAIN_MS = 10 * 60_000;
export const DOZE_AFTER_MS = 60_000;
/** One wave is the first half of a 4.8 second loop (hx-wave in hex.css); this ends in the quiet half of the second. */
export const WAVING = 8.5, ONE_WAVE = 2.5;

/** What he does left alone: how long at least and at most, and how often it comes up compared with the others. */
export const FREE: { pose: Pose; least: number; most: number; weight: number }[] = [
  { pose: "hello", least: 6, most: 9, weight: 1 },
  { pose: "think", least: 9, most: 20, weight: 3 },
  { pose: "hack", least: 14, most: 32, weight: 3 },
  { pose: "read", least: 14, most: 32, weight: 3 },
  { pose: "sleep", least: 12, most: 20, weight: 1 },
  { pose: "grumpy", least: 5, most: 8, weight: 1 },
];

/** The next thing to do, never one of the recent ones (the latest last). Returns its place in FREE. */
export function pickFree(recent: Pose[], random = Math.random): number {
  const greeted = recent.at(-1) === "hello"; // a nap or a sulk right after a hello would look like it was about you
  const open = FREE.map((f, n) => ({ n, f })).filter(({ f }) => !recent.includes(f.pose) && !(greeted && (f.pose === "sleep" || f.pose === "grumpy")));
  let at = random() * open.reduce((sum, { f }) => sum + f.weight, 0);
  for (const { n, f } of open) { at -= f.weight; if (at < 0) return n; }
  return open[open.length - 1].n;
}

/** How long to hold a face, in tenths of a second: a blink stays a blink, the rest varies. */
export const holdFace = (tenths: number, random = Math.random) => (tenths <= 1 ? tenths : Math.max(2, Math.round(tenths * (0.65 + random() * 0.8))));

/** Tenths of a second until the next fidget. */
export const untilFidget = (random = Math.random) => Math.round((5 + random() * 8) * 10);
/** How fast his loops run from now on, around the usual 1. */
export const pace = (random = Math.random) => 0.85 + random() * 0.3;

/** Small movements of his whole body, on top of whatever the pose does. Each ends where it began. */
export const FIDGETS: { frames: Keyframe[]; ms: number }[] = [
  { ms: 520, frames: [{ transform: "none" }, { transform: "scale(1.05, .93)", offset: 0.25 }, { transform: "translateY(-10px) scale(.98, 1.03)", offset: 0.55 }, { transform: "scale(1.03, .96)", offset: 0.8 }, { transform: "none" }] }, // a hop
  { ms: 1500, frames: [{ transform: "none" }, { transform: "rotate(-4deg)", offset: 0.3 }, { transform: "rotate(-4deg)", offset: 0.65 }, { transform: "none" }] }, // leans over to look
  { ms: 1500, frames: [{ transform: "none" }, { transform: "rotate(4deg)", offset: 0.3 }, { transform: "rotate(4deg)", offset: 0.65 }, { transform: "none" }] },
  { ms: 1300, frames: [{ transform: "none" }, { transform: "scale(.96, 1.06)", offset: 0.4 }, { transform: "scale(.96, 1.06)", offset: 0.6 }, { transform: "scale(1.02, .98)", offset: 0.82 }, { transform: "none" }] }, // a stretch
  { ms: 620, frames: [{ transform: "none" }, { transform: "translateX(-3px) rotate(-1.5deg)", offset: 0.2 }, { transform: "translateX(3px) rotate(1.5deg)", offset: 0.4 }, { transform: "translateX(-2px) rotate(-1deg)", offset: 0.6 }, { transform: "translateX(2px) rotate(1deg)", offset: 0.8 }, { transform: "none" }] }, // shakes himself
];
