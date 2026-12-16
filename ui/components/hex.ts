// Hex, the mentor: a small hooded robot (styles and movement in hex.css). Each of his seven poses is a puppet cut from
// the original artwork: the parts (assets/hex/<pose>-<part>.png) are separate, so the head, arms and legs move on their
// own. His face is drawn live on the empty visor, from ASCII characters: "^ ^", "> <", "?".
//
// Left alone he moves from one thing to another, by the rules in hex-life.ts. He keeps the learner company: he reads
// during a lesson, works at his laptop during exercises, is frustrated by a missed answer (hex-scene.ts), and goes after
// the cursor when it comes near (hex-grab.ts). In the chat, his state says what he is doing.
import { afterCursor, armMarkup, grab, hasCursor } from "./hex-grab.js";
import { DOZE_AFTER_MS, FIDGETS, FREE, holdFace, ONE_WAVE, pace, pickFree, untilFidget, WAVING, type Pose } from "./hex-life.js";
import { hexIdle, hexResting, hexStill } from "./hex-motion.js";
import { greeting, missed, scene, watchScene } from "./hex-scene.js";

export type HexState = "idle" | "thinking" | "listening" | "speaking" | "error";
type Size = "s" | "l" | "xl" | "go";

// ---- The poses ---------------------------------------------------------------------------------------------------
/** Where each part sits in the artwork: x, y, width, height. All poses share one coordinate space and one floor. */
const PARTS: Record<Pose, Record<string, number[]>> = {
  hello: { head: [147, 36, 229, 186], arm: [192, 208, 55, 71], body: [172, 188, 157, 125] },
  sleep: { hands: [117, 258, 222, 50], head: [117, 107, 242, 198], body: [313, 216, 97, 89] },
  think: { hand: [255, 161, 51, 65], head: [133, 30, 225, 182], body: [171, 165, 153, 148] },
  hack: { laptop: [155, 205, 258, 104], hand: [200, 249, 58, 40], head: [145, 31, 221, 199], body: [107, 192, 172, 114] },
  read: { book: [210, 184, 162, 100], footl: [153, 252, 68, 60], footr: [327, 254, 50, 57], head: [151, 30, 222, 195], body: [177, 185, 184, 126] },
  chase: { near: [272, 162, 55, 45], far: [334, 119, 38, 52], head: [125, 29, 213, 184], legb: [159, 227, 99, 61], legf: [216, 226, 73, 87], body: [180, 165, 128, 98] },
  grumpy: { foot: [285, 272, 52, 37], head: [158, 9, 235, 184], body: [200, 174, 146, 135] },
};

/** The eyes on the visor: center and size of each, and how far the head is tilted. */
const VISOR: Record<Pose, { left: number[]; right: number[]; tilt: number }> = {
  hello: { left: [243, 155, 1.8], right: [306, 151, 1.7], tilt: 0 },
  sleep: { left: [186, 265, 1.7], right: [250, 255, 1.7], tilt: -10 },
  think: { left: [236, 138, 1.7], right: [290, 119, 1.5], tilt: -18 },
  hack: { left: [241, 183, 1.6], right: [304, 182, 1.5], tilt: 0 },
  read: { left: [250, 160, 1.75], right: [313, 160, 1.6], tilt: 0 },
  chase: { left: [265, 127, 1.5], right: [303, 107, 1.2], tilt: -25 },
  grumpy: { left: [270, 150, 1.9], right: [334, 143, 1.75], tilt: 0 },
};

/** How long each face is held, in tenths of a second, give or take (holdFace). They repeat for as long as the pose lasts. */
type Faces = [string, number][];
const FACES: Record<Pose, Faces> = {
  hello: [["^ ^", 20], ["- -", 1], ["^ ^", 10], ["| |", 12], ["- -", 1]],
  sleep: [["u u", 26], ["- -", 10]],
  think: [["| |", 8], ["- -", 1], ["?", 16], ["o O", 9], ["- -", 1], ["O o", 7]],
  hack: [["\\ /", 12], ["> _", 4], [">  ", 3], ["> _", 4], ["0 1", 2], ["1 0", 2], ["0 0", 2], ["1 1", 2], ["\\ /", 10], ["- -", 1]],
  read: [["^ ^", 16], ["- -", 1], ["^ ^", 12], ["* *", 10]],
  chase: [["> <", 16], ["o o", 8], ["- -", 1]],
  grumpy: [["\\ /", 16], ["- -", 1], ["\\ /", 10], ["x x", 7]],
};
const LISTENING: Faces = [["o o", 16], ["- -", 1], ["O O", 9]];
const GOT_IT: Faces = [["^ ^", 16], ["- -", 1], ["* *", 9], ["^ ^", 12]];

/** What he does for a while: poses, each with the least and most seconds it lasts. They repeat, or
 *  with "random" follow pickFree;
 *  after "once" he goes idle. */
interface Act { name: string; poses: [Pose, number, number][]; random?: boolean; once?: boolean; faces?: Faces }
const ALWAYS = Infinity;
const ACTS: Record<HexState, Act> = {
  idle: { name: "free", random: true, poses: FREE.map((f) => [f.pose, f.least, f.most]) },
  thinking: { name: "thinking", poses: [["think", 10, 15], ["hack", 15, 40]] },
  listening: { name: "listening", poses: [["hello", ALWAYS, ALWAYS]], faces: LISTENING },
  speaking: { name: "speaking", once: true, poses: [["read", 10, 10]] },
  error: { name: "error", once: true, poses: [["grumpy", 10, 10]] },
};
/** In the chat header he is calmer: he stands by, and dozes off when nothing happens for a while. */
const STANDBY: Act = { name: "standby", poses: [["hello", 40, 60], ["sleep", 20, 40]] };
const READING: Act = { name: "reading", poses: [["read", ALWAYS, ALWAYS]] };
const WORKING: Act = { name: "working", poses: [["hack", ALWAYS, ALWAYS]] };
const MISSED: Act = { name: "missed", poses: [["grumpy", ALWAYS, ALWAYS]] };
const DOZING: Act = { name: "dozing", poses: [["sleep", ALWAYS, ALWAYS]] };
const GRABBING: Act = { name: "grabbing", poses: [["chase", ALWAYS, ALWAYS]] };

/** What this Hex should be doing now. The chat comes first, then a missed answer, the cursor, and what the learner does. */
function actOf(h: HTMLElement): Act {
  const state = h.dataset.state as HexState, launcher = h.classList.contains("hex-go"), header = h.classList.contains("hex-l");
  if (state !== "idle") return ACTS[state];
  const wanted = launcher && afterCursor(h);
  if ((launcher || header) && missed()) return MISSED;
  if (wanted) return GRABBING;
  if (header) return STANDBY;
  if (launcher && scene() !== "free") return scene() === "reading" ? READING : WORKING;
  if (hexStill()) return STANDBY;
  return launcher && hexIdle() > DOZE_AFTER_MS ? DOZING : ACTS.idle;
}

// ---- The ASCII characters ----------------------------------------------------------------------------------------
/** Each character as strokes in a 20 by 24 box, so they look the same with every font. */
const GLYPHS: Record<string, string> = {
  "|": "M10 1V23", "-": "M2 13H18", "_": "M2 20H18", "^": "M2.5 20C3.5 2 16.5 2 17.5 20", "u": "M2.5 8C4 21 16 21 17.5 8",
  ">": "M3 3L16.5 12L3 21", "<": "M17 3L3.5 12L17 21", "\\": "M1.5 5L18.5 18", "/": "M18.5 5L1.5 18", "x": "M3 4L17 20M17 4L3 20",
  "o": "M10 5.5A6 6.5 0 1 1 9.99 5.5Z", "O": "M10 2.5A7 9.5 0 1 1 9.99 2.5Z", "0": "M10 2.5A6.5 9.5 0 1 1 9.99 2.5ZM10 10V14", "1": "M4.5 6.5L10.5 3V21M4 21H17",
  "?": "M3.5 8.5C3.5 0 17 0 17 7C17 12 10 11 10 16.5M10 19.5V24", "*": "M10 3V21M2.5 7.5L17.5 16.5M17.5 7.5L2.5 16.5",
  "#": "M7 3V21M13.5 3V21M2 8.5H18.5M2 15.5H18.5", "+": "M10 4V20M2 12H18", "=": "M2 8.5H18M2 16H18", "%": "M17 3L3 21M4 6H8M12 18H16",
  "z": "M3 4.5H16L4 19.5H17", "!": "M10 2V14M10 18V23", ".": "M10 18V23",
};
const glyph = (c: string, x: number, y: number, scale: number, turn = 0, cls = "") =>
  GLYPHS[c] ? `<path class="hx-char ${cls}" d="${GLYPHS[c]}" transform="translate(${x} ${y}) rotate(${turn}) scale(${scale}) translate(-10 -12)"/>` : "";

/** A face: "L R" puts a character at each eye, a single character goes in the middle. Happy faces get cheeks. */
function drawFace(pose: Pose, face: string): string {
  const { left: [lx, ly, ls], right: [rx, ry, rs], tilt } = VISOR[pose];
  const signs = face.length === 1 ? glyph(face, (lx + rx) / 2, (ly + ry) / 2 - 8, ls * 1.45, tilt / 2) : glyph(face[0], lx, ly, ls, tilt) + glyph(face[2], rx, ry, rs, tilt);
  const cheek = (x: number, y: number, s: number, side: number) => `<path class="hx-cheek" d="M-4 -5L4 -3L3 5L-3 3Z" transform="translate(${x} ${y}) scale(${s * side * 0.62} ${s * 0.62})"/>`;
  return signs + (/[\^<?*]/.test(face) ? cheek(lx - 12 * ls, ly + 15 * ls, ls, 1) + cheek(rx + 11 * rs, ry + 15 * rs, rs, -1) : "");
}

// ---- The puppets -------------------------------------------------------------------------------------------------
const part = (pose: Pose, name: string, extra = "") => {
  const [x, y, w, h] = PARTS[pose][name];
  return `<g class="hx-${name}"><image href="assets/hex/${pose}-${name}.png" x="${x}" y="${y}" width="${w}" height="${h}"/>${extra}</g>`;
};
const head = (pose: Pose) => part(pose, "head", `<g class="hx-face">${drawFace(pose, FACES[pose][0][0])}</g>`);
const spark = (...points: string[]) => `<g class="hx-sparks">${points.map((p) => `<polygon points="${p}"/>`).join("")}</g>`;
const screen = (n: number, x: number, y: number, lean: number, w: number, h: number, inner: string) =>
  `<g class="hx-screen hx-screen-${n}"><g transform="translate(${x} ${y}) skewX(${lean})"><rect width="${w}" height="${h}" rx="5"/>${inner}</g></g>`;

/** Parts from back to front, with what surrounds him drawn around them. */
const PUPPETS: Record<Pose, () => string> = {
  hello: () => `<g class="hx-all">${part("hello", "body")}${head("hello")}${part("hello", "arm")}</g>` + spark("375,44 387,51 366,81 361,78", "402,70 407,81 380,94 376,88"),
  sleep: () => `<g class="hx-all">${part("sleep", "body")}${head("sleep")}${part("sleep", "hands")}</g><g class="hx-zzz">${[1, 2, 3].map((n) => `<g class="hx-z">${glyph("z", 358, 140, 1.5, -12, "hx-ink")}</g>`).join("")}</g>`,
  think: () => `<g class="hx-all">${part("think", "body")}${head("think")}${part("think", "hand")}</g><g class="hx-query">${glyph("?", 362, 66, 2.6, 6, "hx-ink")}</g>`,
  hack: () => screen(1, 84, 106, 10, 62, 72, `<path d="M8 14H50M8 26H38M8 38H46M8 50H28"/>`) + screen(2, 374, 64, -10, 62, 66, `<path d="M10 16H50M10 28H42M10 40H48M10 52H26"/>`)
    + screen(3, 388, 184, -10, 54, 58, `<path d="M18 18L9 29L18 40M36 18L45 29L36 40M30 14L24 44"/>`) + `<g class="hx-bits">${["0", "1", "0", "1"].map((c, n) => `<g>${glyph(c, [118, 366, 100, 424][n], [226, 190, 250, 262][n], 0.62)}</g>`).join("")}</g>`
    + `<g class="hx-all">${part("hack", "body")}${part("hack", "hand")}${head("hack")}</g>${part("hack", "laptop", `<polygon class="hx-glow" points="275,210 407,209 375,287 246,297"/>`)}`,
  read: () => `<g class="hx-all">${part("read", "body")}${part("read", "footl")}${part("read", "footr")}${head("read")}${part("read", "book")}</g>`
    + `<g class="hx-bulb"><path class="hx-rays" d="M375 25L378 33M413 35L407 41M354 46L363 49M411 62L421 63"/><path d="M380 79C380 70 370 68 370 57A18 18 0 0 1 406 57C406 68 395 70 394 79ZM381 86H392M384 60L387 66L391 60M387 66V78"/></g>`,
  chase: () => `<g class="hx-turn"><g class="hx-all">${part("chase", "legb")}${part("chase", "legf")}${part("chase", "body")}${head("chase")}`
    + `${armMarkup("far", part("chase", "far"))}${armMarkup("near", part("chase", "near"))}</g></g>`,
  grumpy: () => `<g class="hx-puff"><path d="M103 120A16 16 0 1 1 134 119A13 13 0 0 1 135 148A14 14 0 1 1 110 149A15 15 0 1 1 103 120Z"/></g>`
    + `<g class="hx-all">${part("grumpy", "foot")}${part("grumpy", "body")}${head("grumpy")}</g><g class="hx-vein"><path d="M355 18C359 27 354 35 345 35M364 16C364 25 370 30 379 25M348 45C357 42 364 45 362 54M381 36C372 36 368 43 373 52"/></g>`,
};
/** Characters that fly off when he changes pose. */
const BURST = `<g class="hx-burst">${["*", "+", "#", "0", "/", "1", "%", "="].map((c) => `<g>${glyph(c, 260, 180, 1.1)}</g>`).join("")}</g>`;

/** Hex. size: "s" his face beside a reply, "l" in the chat header, "xl" greeting in an empty chat, "go" the corner launcher. */
export function hexFace(size: Size = "l", state: HexState = "idle"): string {
  const pose: Pose = size === "s" || state === "idle" ? "hello" : ACTS[state].poses[0][0];
  const view = size === "s" ? "142 30 240 190" : "100 0 320 322";
  return `<span class="hex hex-${size}" data-state="${state}" aria-hidden="true"><svg viewBox="${view}" focusable="false">`
    + (size === "s" ? `<g class="hx">${head("hello")}</g>`
      : `<ellipse class="hx-shadow" cx="262" cy="311" rx="104" ry="8"/><g class="hx-stage"><g class="hx hx-${pose}">${PUPPETS[pose]()}</g></g>`)
    + `</svg></span>`;
}
/** Sets what every Hex inside root is doing. */
export function hexState(root: ParentNode, state: HexState) {
  root.querySelectorAll<HTMLElement>(".hex").forEach((h) => { h.dataset.state = state; });
}

// ---- Playing ------------------------------------------------------------------------------------------------------
// One clock for every Hex on the page, ten times a second. A Hex is picked up when it appears and forgotten when it is
// removed. Those that cannot be seen wait; when he should stay still (hex-motion.ts) each state shows its first pose and face,
// and when he is resting (nobody did anything for a few seconds) he keeps the pose he is in, with its first face.
interface Playing { act: string; step: number; left: number; pose: Pose; face: number; faceLeft: number; faces: Faces | null; shown: string; scramble: number; greeted: number; recent: Pose[]; age: number; fidget: number }
const playing = new WeakMap<HTMLElement, Playing>();
const NOISE = "#%*+=01x";
const noise = () => NOISE[Math.floor(Math.random() * NOISE.length)];
/** Nothing moves: no crouch, no flying characters, no changing faces. */
const still = () => hexStill() || hexResting();

function setFace(h: HTMLElement, p: Playing, face: string) {
  if (p.shown === face) return;
  p.shown = face;
  const g = h.querySelector(".hx-face");
  if (g) g.innerHTML = drawFace(p.pose, face);
}

/** Crouch, change, spring up: the old pose ducks, characters fly off, and the new one lands with his face still settling. */
function changePose(h: HTMLElement, p: Playing, pose: Pose) {
  const stage = h.querySelector<SVGGElement>(".hx-stage");
  p.pose = pose; p.face = 0; p.shown = ""; p.age = 0; p.fidget = untilFidget();
  if (!stage) return;
  const put = () => { stage.innerHTML = `<g class="hx hx-${p.pose}">${PUPPETS[p.pose]()}</g>${still() ? "" : BURST}`; p.shown = ""; };
  if (still()) { stage.getAnimations().forEach((a) => a.cancel()); put(); return; }
  p.scramble = 6;
  stage.animate([{ transform: "none" }, { transform: "scale(1.1, .8)" }], { duration: 170, easing: "ease-in", fill: "forwards" }).onfinish = (e) => {
    put();
    stage.animate([{ transform: "scale(1.1, .8)" }, { transform: "translateY(-12px) scale(.95, 1.07)", offset: 0.4 }, { transform: "scale(1.04, .95)", offset: 0.7 }, { transform: "none" }], { duration: 460, easing: "ease-out" });
    (e.target as Animation).cancel();
  };
}

/** He waves twice, then his arm stays down. Resting and waking starts the loop again (hex.css), so what he has already
 *  waved is remembered here, and a wave cut short by a rest counts. */
function lowerArm(h: HTMLElement, p: Playing) {
  if (p.pose !== "hello" || (p.age < WAVING * 10 && !(still() && p.age > ONE_WAVE * 10))) return;
  h.querySelector(".hx-hello")?.classList.add("hx-waved");
}

/** A small movement of its own now and then, and a slightly different pace, so a long pose never looks like a loop. */
function fidget(h: HTMLElement, p: Playing) {
  if (--p.fidget > 0) return;
  p.fidget = untilFidget();
  const stage = h.querySelector<SVGGElement>(".hx-stage");
  if (!stage) return;
  const rate = pace(), { frames, ms } = FIDGETS[Math.floor(Math.random() * FIDGETS.length)];
  stage.getAnimations({ subtree: true }).forEach((a) => a.updatePlaybackRate(rate)); // all together, so parts stay in step
  if (p.pose !== "sleep") stage.animate(frames, { duration: ms, easing: "ease-in-out" });
}

/** Moves on to a pose of the act: the next one, or a fresh one when he is free. A greeting comes first, and so does a
 *  wave when he was woken up. */
function nextPose(h: HTMLElement, p: Playing, act: Act, start: boolean, woken = false) {
  const greet = act.random && h.classList.contains("hex-go") && p.greeted !== greeting();
  if (greet) p.greeted = greeting();
  if (act.random) {
    p.step = greet || woken ? act.poses.findIndex(([pose]) => pose === "hello") : pickFree([...p.recent, p.pose]);
    p.recent = [p.pose];
  } else p.step = start ? 0 : (p.step + 1) % act.poses.length;
  const [pose, least, most] = act.poses[p.step];
  p.left = least === ALWAYS ? ALWAYS : Math.round((least + Math.random() * (most - least)) * 10);
  p.face = p.faceLeft = 0;
  if (h.classList.contains("hex-s")) p.pose = pose === "hello" ? pose : p.pose;
  else if (pose !== p.pose) changePose(h, p, pose);
}

let ticks = 0;
function tick() {
  if (document.hidden) return;
  if (++ticks % 4 === 0) watchScene();
  document.querySelectorAll<HTMLElement>(".hex").forEach((h) => {
    const small = h.classList.contains("hex-s");
    if ((small && h.dataset.state === "idle") || !h.getClientRects().length) return;
    const act = actOf(h);
    let p = playing.get(h);
    if (!p) {
      const pose = small ? "hello" : ([...h.querySelector(".hx")!.classList].find((c) => c.startsWith("hx-"))!.slice(3) as Pose);
      p = { act: "", step: 0, left: 0, pose, face: 0, faceLeft: 0, faces: null, shown: "", scramble: 0, greeted: 0, recent: [], age: 0, fidget: untilFidget() };
      playing.set(h, p);
    }
    const greet = act.random && h.classList.contains("hex-go") && p.greeted !== greeting();
    if (p.act !== act.name || greet) { const woken = p.act === DOZING.name; p.act = act.name; nextPose(h, p, act, true, woken); }
    else if (--p.left <= 0) {
      if (act.once) { h.dataset.state = "idle"; return; }
      if (!still()) nextPose(h, p, act, false);
    }
    if (act === GRABBING) grab(h);
    lowerArm(h, p);
    if (!still()) p.age++;
    if (p.scramble > 0) { p.scramble--; setFace(h, p, `${noise()} ${noise()}`); p.faceLeft = 0; p.face = 0; return; }
    const faces = act === GRABBING && hasCursor() ? GOT_IT : act.faces ?? FACES[small ? act.poses[p.step][0] : p.pose];
    if (p.faces !== faces) { p.faces = faces; p.face = p.faceLeft = 0; }
    if (still()) { setFace(h, p, faces[0][0]); p.faceLeft = 0; return; }
    if (p.faceLeft <= 0) { setFace(h, p, faces[p.face % faces.length][0]); p.faceLeft = holdFace(faces[p.face % faces.length][1]); p.face++; }
    p.faceLeft--;
    if (!small && act !== GRABBING) fidget(h, p);
  });
}
setInterval(tick, 100);

/** Loads every part ahead of time, so a pose never appears with pieces missing. */
export function hexPreload() {
  for (const [pose, parts] of Object.entries(PARTS)) for (const name of Object.keys(parts)) new Image().src = `assets/hex/${pose}-${name}.png`;
}

// His eyes follow the pointer: each Hex on the page looks toward it, a little. One listener for all of them, at most
// once a frame.
let queued = false, px = 0, py = 0;
function look() {
  queued = false;
  document.querySelectorAll<HTMLElement>(".hex").forEach((h) => {
    const r = h.getBoundingClientRect();
    if (!r.width) return;
    const clamp = (v: number) => Math.min(1, Math.max(-1, v));
    h.style.setProperty("--hex-look-x", `${(clamp((px - (r.left + r.width / 2)) / 260) * 8).toFixed(1)}px`);
    h.style.setProperty("--hex-look-y", `${(clamp((py - (r.top + r.height / 2)) / 260) * 6).toFixed(1)}px`);
  });
}
document.addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch") return;
  px = e.clientX; py = e.clientY;
  if (!queued) { queued = true; requestAnimationFrame(look); }
}, { passive: true });
