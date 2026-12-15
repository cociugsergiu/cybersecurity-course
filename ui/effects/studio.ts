// Studio: loose brush marks and words of the craft; strokes paint themselves across the page and waves roll through.
import { breath, field, newMover, words } from "./field.js";
import { between, pick, rnd } from "./scene.js";

const HAND = `"Avenir Next", Avenir, "Segoe UI", sans-serif`;

export function studio(texture: string[]) {
  const word = words(texture, "line|tone|form|light|rhythm|shade|contrast|balance|texture|colour|space|motion|gesture");
  return field({
    room: 11_000, few: 5, many: 85, ink: "60,20,70", chalk: "240,220,255",
    mark: (x, y) => ({ x, y, angle: between(-0.7, 0.7), size: between(0.7, 1.4), text: word(), kind: rnd(5) }),
    paint(ctx, a) {
      ctx.lineCap = "round";
      ctx.lineWidth = 6 * a.size;
      ctx.beginPath();
      if (a.kind === 0) { ctx.font = `500 ${Math.round(15 * a.size)}px ${HAND}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(a.text!, 0, 0); return; }
      if (a.kind === 1) { ctx.arc(0, 0, 7 * a.size, 0, Math.PI * 2); ctx.fill(); return; } // a dab
      if (a.kind === 2) { ctx.lineWidth = 2.5; ctx.arc(0, 0, 13 * a.size, 0.4, 5.6); ctx.stroke(); return; } // an open ring
      if (a.kind === 3) { ctx.moveTo(-24 * a.size, 0); ctx.quadraticCurveTo(0, -14 * a.size, 24 * a.size, 2); ctx.stroke(); return; } // a stroke
      ctx.lineWidth = 2.5;
      for (let x = -26; x <= 26; x += 4) ctx.lineTo(x * a.size, Math.sin(x / 5) * 5 * a.size);
      ctx.stroke(); // a squiggle
    },
    mover: (m) => newMover(m, between(4.5, 7.5), 3),
    move(ctx, o, m, color) {
      const a = breath(o, 0.1, 0.4), drawn = 1 - (1 - Math.min(1, o.age / (o.life * 0.6))) ** 2;
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      if (o.kind === 0) { // a wave: three thin lines rolling across the whole width
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = color(a * (0.22 - i * 0.05));
          ctx.beginPath();
          for (let x = 0; x <= m.w; x += 24) ctx.lineTo(x, o.y + i * 13 + Math.sin(x / (110 * o.size) + o.age * 1.3 + o.seed) * 24 * o.size * Math.sin((x / m.w) * Math.PI));
          ctx.stroke();
        }
        return;
      }
      // a brush stroke: several hairs side by side, painted from one end to the other
      ctx.translate(o.x, o.y); ctx.rotate(o.angle * 1.6);
      const long = 190 * o.size, bend = Math.sin(o.seed) * 60;
      for (let hair = -3; hair <= 3; hair++) {
        ctx.strokeStyle = color(a * 0.14); ctx.lineWidth = 3.5 * o.size;
        ctx.beginPath();
        const reach = drawn * (1 - Math.abs(hair) * 0.035);
        for (let t = 0; t <= reach; t += 0.05) ctx.lineTo((t - 0.5) * long, hair * 3.4 * o.size + Math.sin(t * Math.PI) * bend);
        ctx.stroke();
      }
    },
    find: { text: () => pick("✦✶❖"), font: `30px ${HAND}`, cellW: 0, cellH: 32 },
    tile: { glyphs: "●○◐◆▲~", font: `11px ${HAND}` },
  });
}
