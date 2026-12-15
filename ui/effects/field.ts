// The common part of the drawn scenes (every style but Terminal): marks that lie still all over the page, and movers that
// travel across it. A scene says how its marks and movers look; this file lets them answer to the cursor, to ripples,
// to a finished lesson and to the Roadmap in the same way everywhere.
import { between, pick, ringAt, rnd, type Moment, type Scene } from "./scene.js";

export type Mark = { x: number; y: number; angle: number; size: number; text?: string; kind: number };
export type Mover = { x: number; y: number; age: number; life: number; size: number; angle: number; seed: number; kind: number; text?: string };
type Spark = { mark: number; start: number; life: number; hue: number };

export type Look = {
  /** Square pixels of page per mark. */
  room: number;
  mark(x: number, y: number): Mark;
  /** Draws one mark around (0, 0). Fill and stroke color are already set. */
  paint(ctx: CanvasRenderingContext2D, mark: Mark): void;
  mover(m: Moment): Mover;
  /** Draws one mover in page coordinates. color(alpha) gives the phase's color. */
  move(ctx: CanvasRenderingContext2D, o: Mover, m: Moment, color: (alpha: number) => string): void;
  /** Movers on a quiet page, and on the last phase of the Roadmap. */
  few: number; many: number;
  /** Something that lies under the marks, such as a grid. */
  ground?(ctx: CanvasRenderingContext2D, m: Moment): void;
  ink: string; // "r,g,b" of the still marks on a light page
  chalk: string; // and on a dark one
  find: Scene["find"]; tile: Scene["tile"];
};

const STIR_MS = 900, STIR_REACH = 95;

export function field(look: Look): Scene {
  let marks: Mark[] = [], stirred = new Map<number, number>(), sparks: Spark[] = [], movers: Mover[] = [];

  return {
    find: look.find, tile: look.tile,
    still() { stirred = new Map(); sparks = []; movers = []; },

    build(w, h) {
      // One mark per cell of a loose grid, each pushed off its centre: even, but never in rows.
      const step = Math.sqrt(look.room);
      marks = [];
      for (let y = 0; y < h + step; y += step) for (let x = 0; x < w + step; x += step) marks.push(look.mark(x + between(-0.1, 0.7) * step, y + between(-0.1, 0.7) * step));
      stirred = new Map(); sparks = []; movers = [];
    },

    step(m) {
      const { now, dt, pointer, celebrate } = m;
      const k = m.level == null ? 0 : m.level * m.level;
      const most = m.burst ? look.few * 8 : m.level == null ? look.few : look.few + Math.round(m.level * (look.many - look.few) * 0.2 + k * (look.many - look.few) * 0.8);
      const rate = m.burst ? look.few * 6 : (look.few / 5) * (1 + (m.level ?? 0) * 8 + k * 30);
      for (let n = Math.floor(rate * dt + Math.random()); n > 0 && movers.length < most; n--) movers.push(look.mover(m));
      for (const o of movers) o.age += dt * (1 + k * 0.8);
      movers = movers.filter((o) => o.age < o.life);

      for (const [i, since] of stirred) if (now - since > STIR_MS) stirred.delete(i);
      if (pointer) marks.forEach((a, i) => { if (Math.hypot(a.x - pointer.x, a.y - pointer.y) < STIR_REACH) stirred.set(i, now); });

      sparks = celebrate ? sparks.filter((s) => now - s.start < s.life) : [];
      if (celebrate && marks.length) for (let n = Math.floor(marks.length * 0.9 * dt + Math.random()); n > 0; n--) sparks.push({ mark: rnd(marks.length), start: now, life: 500 + rnd(1100), hue: rnd(360) });
    },

    draw(ctx, m) {
      const { now, dark, ripples } = m;
      look.ground?.(ctx, m);
      const rest = `rgba(${dark ? look.chalk : look.ink},${dark ? 0.075 : 0.07})`, light = dark ? 66 : 38;
      const lit = new Map<number, Spark>(sparks.map((s) => [s.mark, s]));
      marks.forEach((a, i) => {
        let color = rest, grow = 1, dx = 0, dy = 0, turn = a.angle;
        const since = stirred.get(i);
        if (since != null) { // the cursor makes it sway, in its own grey
          const s = 1 - (now - since) / STIR_MS;
          dx = Math.sin(now / 90 + i) * 5 * s; dy = Math.cos(now / 110 + i * 2) * 5 * s; turn += Math.sin(now / 130 + i) * 0.5 * s;
        }
        const spark = lit.get(i);
        if (spark) { const s = Math.sin(Math.PI * Math.min(1, (now - spark.start) / spark.life)); color = `hsla(${spark.hue}, 80%, ${light}%, ${0.08 + s * 0.75})`; grow = 1 + s * 0.25; }
        for (const rp of ripples) {
          const s = ringAt(rp, m, Math.hypot(a.x - rp.x, a.y - rp.y));
          if (s > 0.02) { color = `hsla(${rp.hue}, 80%, ${light}%, ${s})`; grow = 1 + s * 0.35; }
        }
        ctx.save();
        ctx.translate(a.x + dx, a.y + dy);
        ctx.rotate(turn);
        ctx.scale(grow, grow);
        ctx.fillStyle = ctx.strokeStyle = color;
        look.paint(ctx, a);
        ctx.restore();
      });
      const strength = m.celebrate ? 0.35 : 1;
      for (const o of movers) { ctx.save(); look.move(ctx, o, m, (a) => `hsla(${m.hue}, 62%, ${light}%, ${a * strength})`); ctx.restore(); }
    },
  };
}

/** Rises from 0, holds at 1, and falls back to 0 over a mover's life. */
export const breath = (o: Mover, rise = 0.2, fall = 0.35) => { const t = o.age / o.life; return Math.max(0, Math.min(1, t / rise, (1 - t) / fall)); };
export const newMover = (m: Moment, life: number, kinds: number): Mover => ({ x: Math.random() * m.w, y: Math.random() * m.h, age: 0, life, size: between(0.7, 1.4), angle: between(-0.5, 0.5), seed: Math.random() * 1000, kind: rnd(kinds) });
export const words = (texture: string[], otherwise: string) => { const list = texture.length ? texture : otherwise.split("|"); return () => pick(list); };
