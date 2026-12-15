// Lab: graph paper with formulas and measured points; curves plot themselves point by point.
import { breath, field, newMover, words } from "./field.js";
import { between, rnd } from "./scene.js";

const SANS = `"Helvetica Neue", "Segoe UI", Arial, sans-serif`, MATH = `"STIX Two Text", "Cambria Math", "Times New Roman", serif`;
// Each plots x from 0 to 1 to a height between -1 and 1; s makes every plot a little different.
const CURVES: ((x: number, s: number) => number)[] = [
  (x, s) => Math.sin(x * (9 + (s % 5))), (x, s) => Math.exp(-((x - 0.5) ** 2) * (18 + (s % 14))) * 1.8 - 0.9,
  (x, s) => Math.exp(-3 * x) * Math.cos(x * (20 + (s % 9))), (x, s) => 2 / (1 + Math.exp(-(x - 0.5) * (10 + (s % 8)))) - 1,
];

export function lab(texture: string[]) {
  const formula = words(texture, "E = mc²|F = ma|PV = nRT|Δx·Δp ≥ ħ/2|a² + b² = c²|∫ f(x) dx|λ = h/p|pH = −log[H⁺]|ΔG = ΔH − TΔS|σ/√n|e^{iπ} + 1 = 0|v = λf");
  const GRID = 28;
  return field({
    room: 14_000, few: 4, many: 70, ink: "10,60,75", chalk: "190,240,250",
    mark: (x, y) => ({ x: Math.round(x / GRID) * GRID, y: Math.round(y / GRID) * GRID, angle: 0, size: between(0.8, 1.3), text: formula(), kind: rnd(6) }),
    ground(ctx, m) {
      ctx.strokeStyle = `rgba(${m.dark ? "190,240,250" : "10,60,75"},${m.dark ? 0.028 : 0.035})`; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < m.w; x += GRID) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, m.h); }
      for (let y = 0; y < m.h; y += GRID) { ctx.moveTo(0, y + 0.5); ctx.lineTo(m.w, y + 0.5); }
      ctx.stroke();
    },
    paint(ctx, a) {
      ctx.lineWidth = 1.8;
      const r = 5 * a.size;
      ctx.beginPath();
      if (a.kind < 3) { ctx.font = `italic ${Math.round(16 * a.size)}px ${MATH}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(a.text!, 0, 0); }
      else if (a.kind === 3) { ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill(); }
      else if (a.kind === 4) { ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke(); }
      else { for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos((i * Math.PI) / 3) * r * 2.6, Math.sin((i * Math.PI) / 3) * r * 2.6); ctx.closePath(); ctx.stroke(); } // a ring of six
    },
    mover: (m) => newMover(m, between(5, 8), CURVES.length),
    move(ctx, o, _m, color) {
      const a = breath(o, 0.08, 0.35), drawn = Math.min(1, o.age / (o.life * 0.65)), w = 250 * o.size, h = 46 * o.size, f = CURVES[o.kind];
      ctx.translate(o.x - w / 2, o.y);
      ctx.strokeStyle = color(a * 0.2); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -h * 1.3); ctx.lineTo(0, h * 1.3); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.stroke();
      ctx.strokeStyle = color(a * 0.3); ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let t = 0; t <= drawn; t += 0.01) ctx.lineTo(t * w, -f(t, o.seed) * h);
      ctx.stroke();
      ctx.fillStyle = color(a * 0.55); // measured points, never exactly on the line
      for (let i = 0; i / 13 <= drawn; i++) { ctx.beginPath(); ctx.arc((i / 13) * w, -f(i / 13, o.seed) * h + Math.sin(o.seed * (i + 1)) * 5, 2.6, 0, Math.PI * 2); ctx.fill(); }
    },
    find: { text: () => `№ ${100 + rnd(900)}`, font: `bold 18px ${SANS}`, cellW: 0, cellH: 22 },
    tile: { glyphs: "0123456789+−×=πλΔ∑", font: `11px ${SANS}` },
  });
}
