// The moving background, whatever the style. Decoration only: nothing here reads or changes course data.
//
// - A fixed canvas behind the page is filled by a scene (one per style, see scene.ts).
// - A click on the bare background sends a ripple through it, coloring it for a moment.
// - The Sessions tile has its own rain, which gets denser, faster and warmer as sessions are completed.
// - On the Roadmap the background gets busier with each phase scrolled past.
// - When a session has just been completed, it pours for two seconds.
// - Now and then a hidden find appears for a few seconds; clicking it in time counts.
// - Behind a finished lesson everything flashes in random colors, for as long as the lesson is open.
//
// Everything is drawn on <canvas>, so the strict Content-Security-Policy (no inline styles) is untouched.
// People who ask their system for reduced motion get the still background and nothing that moves.
import { RING_SPEED, RING_WAKE, rnd, sizeCanvas, type Moment, type Ripple, type Scene } from "./scene.js";

type Find = { x: number; y: number; w: number; h: number; text: string; from: number; until: number };
const FIND_MS = 8000;
// The rain in the Sessions tile. level runs from 0 to 1.
// Each letter that fell is kept for a moment and redrawn fresh every frame, fading by its age, then dropped. (Dimming
// the old picture instead never quite reaches zero on a canvas, and the leftovers build up into grey lines.)
type Glyph = { x: number; y: number; text: string; hue: number; age: number };
type Rain = { canvas: HTMLCanvasElement; heads: number[]; level: number; cw: number; ch: number; glyphs: Glyph[] };

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const darkScheme = matchMedia("(prefers-color-scheme: dark)");

let scene: Scene;
let bg: HTMLCanvasElement | null = null;
let ripples: Ripple[] = [];
let tile: Rain | null = null;
let pageLevel: number | null = null, pageNow = 0; // the Roadmap's level, and the value easing toward it
let running = false, frame = 0, last = 0, hueSeed = 150, hue = 150;
let burstUntil = 0;
let find: Find | null = null, nextFindAt = 0;
let onFound: (() => void) | null = null;
let celebrate = false;
let pointer: { x: number; y: number } | null = null;

const moment = (now: number, dt: number): Moment => ({
  now, dt, w: window.innerWidth, h: window.innerHeight, dark: darkScheme.matches, hue, ripples, celebrate,
  burst: now < burstUntil, level: pageLevel == null ? null : pageNow, pointer,
});

/** Chooses the scene. Takes effect at once when the background is already on screen. */
export function useScene(next: Scene) {
  scene = next;
  find = null;
  if (bg) { build(); sizeTile(); }
}

function build() {
  if (!bg) return;
  const w = window.innerWidth, h = window.innerHeight;
  scene.build(w, h, darkScheme.matches);
  sizeCanvas(bg, w, h);
  draw(moment(performance.now(), 0));
}

function draw(m: Moment) {
  if (!bg) return;
  const ctx = bg.getContext("2d")!;
  ctx.clearRect(0, 0, m.w, m.h);
  scene.draw(ctx, m);
  if (find) drawFind(ctx, m);
  ripples = ripples.filter((rp) => ((m.now - rp.start) / 1000) * RING_SPEED - RING_WAKE < Math.hypot(m.w, m.h));
}

// A hidden find: fades in, holds, fades out.
function drawFind(ctx: CanvasRenderingContext2D, m: Moment) {
  const f = find!, left = f.until - m.now;
  const a = Math.max(0, Math.min(1, (m.now - f.from) / 600, left / 900));
  ctx.clearRect(f.x - 2, f.y - 1, f.w + 4, f.h + 1);
  ctx.font = scene.find.font;
  ctx.fillStyle = `hsla(45, 95%, ${m.dark ? 62 : 36}%, ${a * (0.75 + 0.25 * Math.sin(m.now / 160))})`;
  // Letter by letter on the scene's own grid, or as one piece of text where the scene has no grid.
  if (scene.find.cellW) for (let i = 0; i < f.text.length; i++) ctx.fillText(f.text[i], f.x + i * scene.find.cellW, f.y);
  else ctx.fillText(f.text, f.x, f.y);
  if (left <= 0) find = null;
}

// level 0 is a slow blue drizzle, level 1 a fast golden downpour.
function drawTile(dt: number) {
  if (!tile) return;
  const { canvas, heads, level, cw, ch } = tile;
  const ctx = canvas.getContext("2d")!;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const tRows = Math.ceil(h / ch);
  const tail = 0.9 - level * 0.4; // seconds a letter stays visible: shorter tails in a fast downpour
  // Matrix green at every level; progress turns up its color, brightness and glow.
  const rainHue = 138, sat = 40 + level * 60, glow = level * 9;
  const speed = 3 + level * 24; // rows per second
  const alpha = 0.3 + level * 0.65;
  const light = darkScheme.matches ? 42 + level * 22 : 30 + level * 8;
  for (let c = 0; c < heads.length; c++) {
    if (heads[c] < 0) {
      // An idle column starts a drop now and then; far more often at a high level.
      if (Math.random() < dt * (0.05 + level * 2.2)) heads[c] = 0;
      continue;
    }
    const before = Math.floor(heads[c]);
    heads[c] += speed * dt * (0.6 + ((c * 7) % 5) / 6);
    const row = Math.floor(heads[c]);
    if (row !== before) tile.glyphs.push({ x: c * cw, y: row * ch, text: scene.tile.glyphs[rnd(scene.tile.glyphs.length)], hue: rainHue + ((c * 7) % 10) - 5, age: 0 });
    if (row > tRows) heads[c] = -1;
  }
  // A clean frame, then every letter still alive, the newest brightest.
  ctx.clearRect(0, 0, w, h);
  tile.glyphs = tile.glyphs.filter((g) => (g.age += dt) < tail);
  ctx.shadowColor = `hsla(${rainHue}, 100%, 55%, ${0.35 + level * 0.5})`;
  ctx.shadowBlur = glow;
  for (const g of tile.glyphs) {
    const head = g.age < 0.07; // the newest letter of a drop is the brightest, almost white
    ctx.fillStyle = `hsla(${g.hue}, ${head ? sat * 0.6 : sat}%, ${head ? Math.min(92, light + 28) : light}%, ${alpha * (1 - g.age / tail)})`;
    ctx.fillText(g.text, g.x, g.y);
  }
  ctx.shadowBlur = 0;
}

function tick(now: number) {
  if (!running) return;
  frame = requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000);
  if (dt < 1 / 40) return; // about 30 frames a second is plenty for this
  last = now;
  if (pageLevel != null) pageNow += (pageLevel - pageNow) * Math.min(1, dt * 1.5);
  const m = moment(now, dt);
  scene.step(m);
  pointer = null;
  // Nothing to find while the learner is writing, and nothing behind a lesson: it would pull the eye away from an answer.
  if (!celebrate && !find && now > nextFindAt && !document.activeElement?.matches("textarea, input, select")) { placeFind(now); nextFindAt = now + 50_000 + rnd(70_000); }
  draw(m);
  drawTile(dt);
}

function start() {
  if (running || reduced.matches || document.hidden) return;
  running = true;
  last = performance.now();
  frame = requestAnimationFrame(tick);
}
function pause() {
  running = false;
  cancelAnimationFrame(frame);
}

// Is this point bare page, with no card, tile or control on top of it?
function bare(x: number, y: number): boolean {
  const el = document.elementFromPoint(x, y);
  return el === document.body || el === document.documentElement || (el instanceof HTMLElement && (el.id === "view" || el.classList.contains("shell") || el.classList.contains("tiles")));
}

// Put a find where the bare page shows through, so it is never hidden behind a card.
function placeFind(now: number) {
  const { font, cellW, cellH } = scene.find, text = scene.find.text();
  const ctx = bg!.getContext("2d")!;
  ctx.font = font;
  const w = cellW ? text.length * cellW : Math.ceil(ctx.measureText(text).width);
  const stepX = cellW || 8;
  for (let tries = 0; tries < 30; tries++) {
    const x = (1 + rnd(Math.max(1, Math.floor((window.innerWidth - w) / stepX) - 2))) * stepX, y = (1 + rnd(Math.max(1, Math.floor(window.innerHeight / cellH) - 2))) * cellH;
    if ([x, x + w].every((px) => bare(px, y + cellH / 2))) { find = { x, y, w, h: cellH, text, from: now, until: now + FIND_MS }; return; }
  }
}

function onClick(ev: MouseEvent) {
  if (!bg || reduced.matches) return;
  // The page may have scrolled or changed since the find was placed: it only counts while nothing covers the spot.
  if (find && ev.clientX >= find.x - 6 && ev.clientX <= find.x + find.w + 6 && ev.clientY >= find.y - 6 && ev.clientY <= find.y + find.h + 6 && bare(ev.clientX, ev.clientY)) {
    find = null;
    ripples.push({ x: ev.clientX, y: ev.clientY, start: performance.now(), hue: 45 });
    onFound?.();
    return;
  }
  // Only the bare page ripples. Cards, tiles, the menu and every control keep their clicks to themselves.
  if ((ev.target as HTMLElement).closest(".card, .tile, nav, a, button, input, textarea, select, label, summary, .sheet")) return;
  hueSeed = (hueSeed + 47) % 360;
  ripples.push({ x: ev.clientX, y: ev.clientY, start: performance.now(), hue: hueSeed });
  if (ripples.length > 6) ripples.shift();
  start();
}

// Resizing fires many events in a row; rebuild once things have settled.
let resizeTimer = 0;
const onResize = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (!bg) return; build(); sizeTile(); }, 150);
};
const onScheme = () => { if (bg) build(); };
const onReduced = () => {
  if (!bg) return;
  if (reduced.matches) { pause(); ripples = []; find = null; scene.still(); build(); } else start();
};
const wake = () => { if (bg) start(); };
// Only the bare background reacts to the cursor: over the lesson, a card or the menu nothing happens.
const onPointer = (ev: PointerEvent) => {
  if ((ev.target as HTMLElement).closest?.(".card, .tile, nav, .sheet, a, button, input, textarea, select, label")) return;
  pointer = { x: ev.clientX, y: ev.clientY };
};
const onVisibility = () => (document.hidden ? pause() : bg && start());

function sizeTile() {
  if (!tile) return;
  const ctx = sizeCanvas(tile.canvas, tile.canvas.clientWidth, tile.canvas.clientHeight);
  ctx.font = scene.tile.font;
  tile.heads = Array.from({ length: Math.ceil(tile.canvas.clientWidth / tile.cw) }, () => -1);
}

/** The Roadmap: from 0 to 1, how busy the background is; null puts them back to normal. */
export function fxPageRain(level: number | null) {
  if (level == null || !bg) { pageLevel = null; pageNow = 0; return; }
  if (pageLevel == null) pageNow = level; // arriving on the page: start at the right strength
  pageLevel = Math.max(0, Math.min(1, level));
  start();
}

/** Turn the effects on. Safe to call on every render. party: the flashing background of a finished lesson. */
export function fxToday(view: HTMLElement, done: number, total: number, pageHue = 150, found: (() => void) | null = null, party = false) {
  hue = pageHue;
  onFound = found;
  celebrate = party;
  clearTimeout(fadeTimer);
  bg?.classList.remove("fading");
  if (party) find = null;
  if (!bg) {
    bg = document.createElement("canvas");
    bg.id = "fx";
    bg.setAttribute("aria-hidden", "true");
    document.body.prepend(bg);
    document.addEventListener("click", onClick);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    // Some browsers open a tab as hidden and never announce that it became visible; the first movement starts things.
    window.addEventListener("focus", wake);
    document.addEventListener("pointermove", wake);
    document.addEventListener("pointermove", onPointer);
    darkScheme.addEventListener("change", onScheme);
    reduced.addEventListener("change", onReduced);
    build();
    // With ?preview in the address the first find shows up almost at once, to try the effect out.
    nextFindAt = performance.now() + (location.search.includes("preview") ? 1500 : 20_000 + rnd(25_000));
  }
  // ?preview=120 in the address shows how the tile will look after 120 sessions, without touching any data.
  const preview = Number(new URLSearchParams(location.search).get("preview"));
  const level = Math.max(0, Math.min(1, (preview > 0 ? preview : done) / Math.max(1, total)));
  const canvas = view.querySelector<HTMLCanvasElement>("canvas.rain");
  tile = canvas ? { canvas, heads: [], level, cw: 9, ch: 11, glyphs: [] } : null;
  if (canvas) {
    sizeTile();
    canvas.parentElement!.dataset.level = String(Math.min(5, Math.floor(level * 6)));
  }
  start();
}

/** Fade the background out after `after` ms, then turn it off. Any later fxToday or fxStop cancels the fade. */
let fadeTimer = 0;
export function fxFadeOut(after: number) {
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    bg?.classList.add("fading");
    fadeTimer = setTimeout(fxStop, 1400); // matches the CSS transition
  }, after);
}

/** Turn the effects off, for a screen that should stay still. */
export function fxStop() {
  clearTimeout(fadeTimer);
  if (!bg) return;
  pause();
  document.removeEventListener("click", onClick);
  window.removeEventListener("resize", onResize);
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("focus", wake);
  document.removeEventListener("pointermove", wake);
  document.removeEventListener("pointermove", onPointer);
  darkScheme.removeEventListener("change", onScheme);
  reduced.removeEventListener("change", onReduced);
  clearTimeout(resizeTimer);
  bg.remove();
  bg = null; tile = null; pageLevel = null; ripples = []; find = null; celebrate = false; pointer = null; scene.still();
}

/** Two seconds of heavy rain, for the moment a session is completed. */
export function fxBurst() {
  if (!bg || reduced.matches) return;
  burstUntil = performance.now() + 2200;
  start();
}

/** A colored ripple from a point on the page. */
export function fxRipple(x: number, y: number, hue: number) {
  if (!bg || reduced.matches) return;
  ripples.push({ x, y, start: performance.now(), hue });
  start();
}
