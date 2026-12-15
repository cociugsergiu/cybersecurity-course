// What a style has to bring to the moving background. The stage (stage.ts) owns everything the styles share: when things
// run, the cursor, clicks, hidden finds, fading. A scene only knows how its own background is built, moved and drawn.

export type Ripple = { x: number; y: number; start: number; hue: number };
/** Everything a scene needs to know about this frame. */
export type Moment = {
  now: number; dt: number; w: number; h: number; dark: boolean;
  /** The color of the phase the learner is in. */
  hue: number;
  ripples: Ripple[];
  /** The party behind a finished lesson. */
  celebrate: boolean;
  /** A short downpour when a session has just been completed. */
  burst: boolean;
  /** On the Roadmap, 0 to 1: how many phases have been scrolled past. null on every other page. */
  level: number | null;
  /** Where the cursor just moved over bare page, or null. */
  pointer: { x: number; y: number } | null;
};
export type Scene = {
  build(w: number, h: number, dark: boolean): void;
  /** Moves the scene on by m.dt. */
  step(m: Moment): void;
  draw(ctx: CanvasRenderingContext2D, m: Moment): void;
  /** Forgets everything that moves, for a screen that should stand still. */
  still(): void;
  /** The text of a hidden find, the font it is set in, and the grid it sits on. */
  find: { text(): string; font: string; cellW: number; cellH: number };
  /** Characters that fall in the Sessions tile, and their font. */
  tile: { glyphs: string; font: string };
};

export const rnd = (n: number) => Math.floor(Math.random() * n);
export const between = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(list: ArrayLike<T>): T => list[rnd(list.length)];

export const RING_SPEED = 460, RING_EDGE = 26, RING_WAKE = 170;
/** How strongly a ripple colors something at this distance from its centre: a ring that leaves a short wake. */
export function ringAt(rp: Ripple, m: Moment, distance: number): number {
  const radius = ((m.now - rp.start) / 1000) * RING_SPEED;
  const d = distance - radius, strength = d > 0 ? 1 - d / RING_EDGE : 1 + d / RING_WAKE;
  return strength <= 0 ? 0 : Math.min(1, strength * strength * Math.max(0, 1 - radius / Math.hypot(m.w, m.h)) ** 1.4 * 1.15);
}

/** A canvas sized for the screen: sharp on a laptop, but never more than about six million pixels, because on a very
    large window full resolution would cost a lot of memory and drawing time for something that is only decoration. */
export function sizeCanvas(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(6_000_000 / Math.max(1, w * h)));
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textBaseline = "top";
  return ctx;
}
