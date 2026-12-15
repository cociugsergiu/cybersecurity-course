// Hovering a card that is a link (Sessions, Knowledge gaps), or reaching it with the keyboard, grows thin green circuit
// traces out of its border. Each trace wanders through the gaps of the page, turning when it meets a nearby card, so
// the traces wrap around their neighbours. They are new and different every time, and fade when the pointer moves on.
// They are drawn on a layer behind the page, so they never cover text; where one meets a neighbour, a short stretch of
// that neighbour's border lights up green. Under reduced motion only the border lights up.
import { view } from "../app/view.js";

const SVG = "http://www.w3.org/2000/svg";
const CARDS = ".tiles > a.tile"; // only the Today tiles that lead somewhere: Sessions and Knowledge gaps
const NEAR = ".tile, .card, .pagehead, .rank, nav"; // what the traces go around
const REACH = 130; // how far from the card a trace may wander, in pixels
const CLEAR = 4; // how close a trace may pass along another card's border
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

type Box = { l: number; t: number; r: number; b: number };
type Near = Box & { el: HTMLElement; radius: number };
/** Where a trace ran into a neighbour: the edge it met (l, r, t or b), the point, and how far along the trace. */
type Touch = { o: Near; edge: "l" | "r" | "t" | "b"; x: number; y: number; along: number };
let current: { card: HTMLElement; layers: SVGSVGElement[] } | null = null;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const inside = (x: number, y: number, o: Box, pad: number) => x > o.l - pad && x < o.r + pad && y > o.t - pad && y < o.b + pad;

/** The boxes, in page coordinates, a trace must not run into: the card itself and everything near it. */
function obstacles(card: HTMLElement, area: Box): Near[] {
  const boxes: Near[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(NEAR)) {
    if (el.contains(card) && el !== card) continue; // a container of the card, not a neighbour
    const r = el.getBoundingClientRect();
    const o = { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY, el, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 };
    if (r.width && o.r > area.l && o.l < area.r && o.b > area.t && o.t < area.b) boxes.push(o);
  }
  return boxes;
}

/**
 * One trace: it leaves the card's border at a random point, then runs in straight pieces with right-angle turns. A
 * piece stops early when it would touch a card, and the trace turns there, so it follows the gaps around its neighbours.
 */
function walk(card: HTMLElement, own: Box, area: Box, blocked: Near[]): { points: [number, number][]; vias: [number, number][]; touches: Touch[] } {
  const w = own.r - own.l, h = own.b - own.t, p = Math.random() * 2 * (w + h);
  let x: number, y: number, dx: number, dy: number;
  if (p < w) { x = own.l + p; y = own.t; dx = 0; dy = -1; }
  else if (p < w + h) { x = own.r; y = own.t + p - w; dx = 1; dy = 0; }
  else if (p < 2 * w + h) { x = own.r - (p - w - h); y = own.b; dx = 0; dy = 1; }
  else { x = own.l; y = own.b - (p - 2 * w - h); dx = -1; dy = 0; }
  const points: [number, number][] = [[x, y]], vias: [number, number][] = [], touches: Touch[] = [];
  let length = 0;
  const free = (px: number, py: number) => inside(px, py, area, 0) && !blocked.some((o) => inside(px, py, o, CLEAR));
  let budget = rand(40, 190); // total length
  for (let piece = 0; piece < 9 && budget > 4; piece++) {
    const want = Math.min(budget, piece === 0 ? rand(4, 9) : rand(6, 46));
    let moved = 0;
    while (moved < want) {
      const nx = x + dx * 2, ny = y + dy * 2;
      // The first steps leave the card's own border; after that the card counts as an obstacle like the others.
      if (!(piece === 0 && moved < 2 ? inside(nx, ny, area, 0) : free(nx, ny))) break;
      x = nx; y = ny; moved += 2;
    }
    length += moved;
    budget -= moved;
    // Stopped by a neighbour, not by its own length: note the edge it met, so that edge can light up there.
    if (moved < want) {
      const hit = blocked.find((o) => o.el !== card && inside(x + dx * 2, y + dy * 2, o, CLEAR));
      if (hit) touches.push({ o: hit, edge: dx > 0 ? "l" : dx < 0 ? "r" : dy > 0 ? "t" : "b", x: x + dx * CLEAR, y: y + dy * CLEAR, along: length });
    }
    if (moved > 0) points.push([x, y]);
    // Turn left or right; once in a while a corner gets a via, the small ring where a real trace changes layer.
    const turns: [number, number][] = [[dy, dx], [-dy, -dx]].filter(([tx, ty]) => free(x + tx * 3, y + ty * 3)) as [number, number][];
    if (!turns.length) break;
    if (moved > 0 && Math.random() < 0.18) vias.push([x, y]);
    [dx, dy] = pick(turns);
  }
  return { points, vias, touches: touches.map((t) => ({ ...t, along: length ? t.along / length : 1 })) };
}

/**
 * A short glow along a neighbour's border where a trace met it, brightest at the touch and fading to both sides.
 * Kept to the straight part of the edge, clear of the rounded corners.
 */
function glow(top: SVGSVGElement, area: Box, t: Touch, startMs: number, id: number) {
  const { o } = t, span = rand(22, 40), inset = o.radius + 1;
  const flat = t.edge === "t" || t.edge === "b";
  const lo = flat ? Math.max(o.l + inset, t.x - span) : Math.max(o.t + inset, t.y - span);
  const hi = flat ? Math.min(o.r - inset, t.x + span) : Math.min(o.b - inset, t.y + span);
  if (hi - lo < 8) return;
  const fixed = t.edge === "l" ? o.l : t.edge === "r" ? o.r : t.edge === "t" ? o.t : o.b;
  const [x1, y1, x2, y2] = flat ? [lo, fixed, hi, fixed] : [fixed, lo, fixed, hi];
  const grad = document.createElementNS(SVG, "linearGradient");
  grad.id = `cg${id}`;
  grad.setAttribute("gradientUnits", "userSpaceOnUse");
  for (const [k, v] of [["x1", x1], ["y1", y1], ["x2", x2], ["y2", y2]] as const) grad.setAttribute(k, (v - (k[0] === "x" ? area.l : area.t)).toFixed(1));
  const mid = ((flat ? t.x : t.y) - lo) / (hi - lo);
  for (const [off, a] of [[0, 0], [Math.max(0.05, Math.min(0.95, mid)), 1], [1, 0]]) {
    const stop = document.createElementNS(SVG, "stop");
    stop.setAttribute("offset", String(off));
    stop.style.stopColor = "var(--matrix)"; // a CSS variable works in a style, not in the attribute
    stop.setAttribute("stop-opacity", String(a));
    grad.append(stop);
  }
  const line = document.createElementNS(SVG, "path");
  line.setAttribute("d", `M${(x1 - area.l).toFixed(1)} ${(y1 - area.t).toFixed(1)}L${(x2 - area.l).toFixed(1)} ${(y2 - area.t).toFixed(1)}`);
  line.style.stroke = `url(#cg${id})`; // inline, so the layer's own green stroke does not win
  line.style.transitionDelay = `${Math.round(startMs)}ms`;
  top.querySelector("defs")!.append(grad);
  top.append(line);
}

function grow(card: HTMLElement): SVGSVGElement[] {
  const r = card.getBoundingClientRect();
  const own = { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY };
  const area = { l: own.l - REACH, t: own.t - REACH, r: own.r + REACH, b: own.b + REACH };
  const blocked = obstacles(card, area);
  const layer = document.createElementNS(SVG, "svg");
  layer.classList.add("circuits");
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("width", String(area.r - area.l));
  layer.setAttribute("height", String(area.b - area.t));
  layer.style.left = `${area.l}px`;
  layer.style.top = `${area.t}px`;
  // A second layer above the cards, for the bits of their borders that light up where traces meet them.
  const top = layer.cloneNode() as SVGSVGElement;
  top.classList.add("touches");
  top.append(document.createElementNS(SVG, "defs"));
  const lit = new Set<string>(); // one glow per stretch of an edge
  let glows = 0;
  const at = (x: number, y: number) => `${(x - area.l).toFixed(1)} ${(y - area.t).toFixed(1)}`;
  const count = Math.round((2 * (r.width + r.height)) / rand(34, 52));
  for (let i = 0; i < count; i++) {
    const { points, vias, touches } = walk(card, own, area, blocked);
    if (points.length < 3) continue;
    const delay = rand(0, 180), speed = rand(260, 520);
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", "M" + points.map(([x, y]) => at(x, y)).join("L"));
    path.setAttribute("pathLength", "1");
    if (Math.random() < 0.25) path.classList.add("thin");
    path.style.transitionDelay = `${delay}ms`;
    path.style.transitionDuration = `${speed}ms`;
    const [ex, ey] = points.at(-1)!;
    const pad = document.createElementNS(SVG, "circle");
    pad.setAttribute("cx", at(ex, ey).split(" ")[0]);
    pad.setAttribute("cy", at(ex, ey).split(" ")[1]);
    pad.setAttribute("r", rand(1.4, 2.4).toFixed(1));
    pad.style.transitionDelay = `${delay + speed - 60}ms`;
    layer.append(path, pad);
    for (const t of touches) {
      const key = `${blocked.indexOf(t.o)}${t.edge}${Math.round((t.edge === "t" || t.edge === "b" ? t.x : t.y) / 40)}`;
      if (lit.has(key)) continue;
      lit.add(key);
      glow(top, area, t, delay + speed * t.along * 0.7, glows++);
    }
    for (const [vx, vy] of vias) {
      const via = document.createElementNS(SVG, "circle");
      via.classList.add("via");
      via.setAttribute("cx", at(vx, vy).split(" ")[0]);
      via.setAttribute("cy", at(vx, vy).split(" ")[1]);
      via.setAttribute("r", "2.2");
      via.style.transitionDelay = `${delay + speed / 2}ms`;
      layer.append(via);
    }
  }
  document.body.append(layer, top);
  requestAnimationFrame(() => requestAnimationFrame(() => { layer.classList.add("on"); top.classList.add("on"); })); // after the first paint, so it animates
  return [layer, top];
}

function fade(layers: SVGSVGElement[]) {
  for (const layer of layers) {
    layer.classList.remove("on");
    layer.classList.add("off");
    setTimeout(() => layer.remove(), 300);
  }
}

function enter(card: HTMLElement | null) {
  if (current?.card === card) return;
  if (current) { fade(current.layers); current.card.classList.remove("lit"); current = null; }
  if (!card) return;
  card.classList.add("lit");
  current = { card, layers: reduced.matches ? [] : grow(card) };
}

const cardAt = (t: EventTarget | null) => {
  const card = (t as HTMLElement | null)?.closest?.<HTMLElement>(CARDS) ?? null;
  return card && view.contains(card) ? card : null;
};

view.addEventListener("pointerover", (e) => { if (e.pointerType !== "touch") enter(cardAt(e.target)); });
view.addEventListener("pointerleave", () => enter(null));
view.addEventListener("focusin", (e) => { const t = e.target as HTMLElement; if (t.matches(CARDS) && t.matches(":focus-visible")) enter(t); });
view.addEventListener("focusout", (e) => { if (current?.card === e.target) enter(null); });
// The page is rebuilt on navigation and the layer is placed in page coordinates: drop it when either changes.
window.addEventListener("hashchange", () => enter(null));
window.addEventListener("resize", () => enter(null));
