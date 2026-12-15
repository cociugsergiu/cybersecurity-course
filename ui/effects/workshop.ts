// Workshop: a plan on the drawing board. Fine and heavy grid lines, notes and symbols; new lines, circles and their
// measurements draw themselves in.
import { breath, field, newMover, words } from "./field.js";
import { between, rnd } from "./scene.js";

const DIN = `"DIN Alternate", "Avenir Next Condensed", Bahnschrift, "Arial Narrow", sans-serif`;

export function workshop(texture: string[]) {
  const note = words(texture, "measure twice|cut once|A–A|⌀ 12|45°|1:20|level|check|2 × 4|step 1|keep dry|360 mm|R 8");
  const GRID = 24;
  return field({
    room: 15_000, few: 5, many: 85, ink: "20,60,110", chalk: "200,225,255",
    mark: (x, y) => ({ x: Math.round(x / GRID) * GRID, y: Math.round(y / GRID) * GRID, angle: 0, size: between(0.85, 1.35), text: note(), kind: rnd(6) }),
    ground(ctx, m) {
      for (const [every, alpha] of [[1, 0.022], [5, 0.04]] as const) {
        ctx.strokeStyle = `rgba(${m.dark ? "200,225,255" : "20,60,110"},${m.dark ? alpha * 1.15 : alpha})`; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x < m.w; x += GRID * every) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, m.h); }
        for (let y = 0; y < m.h; y += GRID * every) { ctx.moveTo(0, y + 0.5); ctx.lineTo(m.w, y + 0.5); }
        ctx.stroke();
      }
    },
    paint(ctx, a) {
      const r = 10 * a.size;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (a.kind < 3) { ctx.font = `${Math.round(15 * a.size)}px ${DIN}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(a.text!, 0, 0); }
      else if (a.kind === 3) { ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.moveTo(-r * 1.5, 0); ctx.lineTo(r * 1.5, 0); ctx.moveTo(0, -r * 1.5); ctx.lineTo(0, r * 1.5); ctx.stroke(); } // a centre mark
      else if (a.kind === 4) { ctx.rect(-r * 1.3, -r * 0.8, r * 2.6, r * 1.6); ctx.moveTo(-r * 1.3, r * 0.8); ctx.lineTo(r * 1.3, -r * 0.8); ctx.stroke(); } // a panel
      else { ctx.moveTo(-r, r); ctx.lineTo(-r, -r); ctx.lineTo(r, r); ctx.closePath(); ctx.stroke(); } // a set square
    },
    mover(m) { const o = newMover(m, between(4, 6.5), 3); o.x = Math.round(o.x / GRID) * GRID; o.y = Math.round(o.y / GRID) * GRID; return o; },
    move(ctx, o, _m, color) {
      const a = breath(o, 0.08, 0.35), t = 1 - (1 - Math.min(1, o.age / (o.life * 0.45))) ** 3, long = GRID * Math.round(4 + o.size * 6);
      ctx.translate(o.x + 0.5, o.y + 0.5);
      ctx.strokeStyle = color(a * 0.42); ctx.fillStyle = color(a * 0.55); ctx.lineWidth = 1.5;
      ctx.font = `13px ${DIN}`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.beginPath();
      if (o.kind === 0) { // a circle, opened with the compass, and its diameter
        const r = long / 3;
        ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2); ctx.stroke();
        if (t > 0.9) ctx.fillText(`⌀ ${Math.round(r * 2)}`, 0, 4);
        return;
      }
      if (Math.floor(o.seed) % 2) ctx.rotate(-Math.PI / 2);
      const x = t * long;
      ctx.moveTo(0, -7); ctx.lineTo(0, 7); ctx.moveTo(0, 0); ctx.lineTo(x, 0);
      if (t > 0.95) { ctx.moveTo(x, -7); ctx.lineTo(x, 7); }
      if (o.kind === 2) { ctx.moveTo(x, 0); ctx.lineTo(x, t * long * 0.5); ctx.moveTo(0, 0); ctx.lineTo(0, t * long * 0.5); }
      ctx.stroke();
      ctx.fillText(String(Math.round(x * 5)), long / 2, -6);
    },
    find: { text: () => `⬡ ${10 + rnd(90)}`, font: `bold 21px ${DIN}`, cellW: 0, cellH: 26 },
    tile: { glyphs: "0123456789/×⌀°", font: `12px ${DIN}` },
  });
}
