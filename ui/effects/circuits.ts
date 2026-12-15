// Hovering a card (or focusing a card that is a link) grows thin circuit traces out of its border, fast, and fades them
// when the pointer moves on. The traces are drawn on one layer behind the page, so they only show around the card, in
// the gaps, never over its text. Nothing is drawn when the system asks for reduced motion: the card's border lights up.
import { view } from "../app/view.js";

const SVG = "http://www.w3.org/2000/svg";
const CARDS = ".card, .tile";
const SKIP = ".sheet, .chat, .ctip"; // lessons being read, the chat panel and tooltips stay calm
const REACH = 18; // how far the traces go out from the border, in pixels
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

let current: { card: HTMLElement; layer: SVGSVGElement } | null = null;

/** A small random generator seeded by the card's size, so a card keeps the same pattern each time it is hovered. */
function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Traces along the four edges of a w×h box, in the layer's coordinates (the box starts at REACH, REACH). */
function traces(w: number, h: number): { d: string; end: [number, number]; at: number }[] {
  const r = seeded(Math.round(w) * 31 + Math.round(h));
  const out: { d: string; end: [number, number]; at: number }[] = [];
  const perimeter = 2 * (w + h);
  // Walk around the border; every 34 to 70px a trace leaves it.
  for (let p = 10 + r() * 20; p < perimeter - 10; p += 34 + r() * 36) {
    let x: number, y: number, nx: number, ny: number; // where it starts, and the outward direction
    if (p < w) { x = p; y = 0; nx = 0; ny = -1; }
    else if (p < w + h) { x = w; y = p - w; nx = 1; ny = 0; }
    else if (p < 2 * w + h) { x = w - (p - w - h); y = h; nx = 0; ny = 1; }
    else { x = 0; y = h - (p - 2 * w - h); nx = -1; ny = 0; }
    x += REACH; y += REACH;
    // Out from the border, a turn along it, and sometimes a short step out again.
    const out1 = 4 + r() * 7, side = (r() < 0.5 ? -1 : 1) * (6 + r() * 16), out2 = r() < 0.5 ? 3 + r() * 5 : 0;
    const ax = x + nx * out1, ay = y + ny * out1;
    const bx = ax + (nx === 0 ? side : 0), by = ay + (ny === 0 ? side : 0);
    const cx = bx + nx * out2, cy = by + ny * out2;
    out.push({ d: `M${x.toFixed(1)} ${y.toFixed(1)}L${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}L${cx.toFixed(1)} ${cy.toFixed(1)}`, end: [cx, cy], at: p / perimeter });
  }
  return out;
}

function grow(card: HTMLElement): SVGSVGElement {
  const box = card.getBoundingClientRect();
  const w = box.width, h = box.height;
  const layer = document.createElementNS(SVG, "svg");
  layer.classList.add("circuits");
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("width", String(w + REACH * 2));
  layer.setAttribute("height", String(h + REACH * 2));
  layer.style.left = `${box.left + scrollX - REACH}px`;
  layer.style.top = `${box.top + scrollY - REACH}px`;
  for (const t of traces(w, h)) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", t.d);
    path.setAttribute("pathLength", "1");
    const dot = document.createElementNS(SVG, "circle");
    dot.setAttribute("cx", t.end[0].toFixed(1));
    dot.setAttribute("cy", t.end[1].toFixed(1));
    dot.setAttribute("r", "1.8");
    // They spread clockwise around the card from its top left corner, all out within about 300ms.
    const delay = `${Math.round(t.at * 160)}ms`;
    path.style.transitionDelay = delay;
    dot.style.transitionDelay = `${Math.round(t.at * 160) + 140}ms`;
    layer.append(path, dot);
  }
  document.body.append(layer);
  requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add("on"))); // after the first paint, so it animates
  return layer;
}

function fade(layer: SVGSVGElement) {
  layer.classList.remove("on");
  layer.classList.add("off");
  setTimeout(() => layer.remove(), 260);
}

function enter(card: HTMLElement | null) {
  if (current?.card === card) return;
  if (current) { fade(current.layer); current.card.classList.remove("lit"); current = null; }
  if (!card) return;
  card.classList.add("lit");
  current = { card, layer: reduced.matches ? document.createElementNS(SVG, "svg") : grow(card) };
}

const cardAt = (t: EventTarget | null) => {
  const card = (t as HTMLElement | null)?.closest?.<HTMLElement>(CARDS) ?? null;
  return card && view.contains(card) && !card.closest(SKIP) ? card : null;
};

view.addEventListener("pointerover", (e) => { if (e.pointerType !== "touch") enter(cardAt(e.target)); });
view.addEventListener("pointerleave", () => enter(null));
// A card that is a link shows the same thing when it gets keyboard focus.
view.addEventListener("focusin", (e) => { const t = e.target as HTMLElement; if (t.matches("a.tile, a.card") && t.matches(":focus-visible")) enter(t); });
view.addEventListener("focusout", (e) => { if (current?.card === e.target) enter(null); });
// The page is rebuilt on navigation and the layer is placed in page coordinates: drop it when either changes.
window.addEventListener("hashchange", () => enter(null));
window.addEventListener("resize", () => enter(null));
