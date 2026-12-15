// Manuscript: words from the subject lie scattered like an old page; letters drift down and drops of ink bloom.
import { breath, field, newMover, words } from "./field.js";
import { between, pick, rnd } from "./scene.js";

const SERIF = `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`;
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHKLMNOPQRSTVWæœßéñçø&?!";

export function manuscript(texture: string[]) {
  const word = words(texture, "once|page|ink|verse|margin|chapter|quill|folio|letter|tale|rhyme|memory|voice|sentence|story");
  return field({
    room: 13_000, few: 6, many: 130, ink: "70,45,20", chalk: "255,230,195",
    mark: (x, y) => ({ x, y, angle: between(-0.14, 0.14), size: pick([14, 15, 17, 20, 26]), text: word(), kind: 0 }),
    paint(ctx, a) { ctx.font = `italic ${a.size}px ${SERIF}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(a.text!, 0, 0); },
    mover(m) {
      const o = { ...newMover(m, between(7, 12), 4), text: LETTERS[rnd(LETTERS.length)] };
      if (o.kind) o.y = between(-0.25, 0.75) * m.h; else o.life = between(2.6, 4.2);
      return o;
    },
    move(ctx, o, _m, color) {
      const a = breath(o);
      if (o.kind === 0) { // ink: spreads fast, then slower, with smaller drops around it
        const r = 26 * o.size * (1 - Math.exp(-o.age * 1.6));
        ctx.fillStyle = color(a * 0.13);
        for (let i = 0; i < 6; i++) { const turn = o.seed + i * 1.05, far = i ? r * (0.75 + ((o.seed * (i + 3)) % 1) * 0.6) : 0; ctx.beginPath(); ctx.arc(o.x + Math.cos(turn) * far, o.y + Math.sin(turn) * far, i ? r * (0.14 + ((o.seed * i) % 1) * 0.2) : r, 0, Math.PI * 2); ctx.fill(); }
        return;
      }
      // a letter sinks like a leaf, swinging from side to side
      ctx.translate(o.x + Math.sin(o.age * 1.3 + o.seed) * 38, o.y + o.age * 34 * o.size);
      ctx.rotate(Math.sin(o.age * 1.1 + o.seed) * 0.6);
      ctx.font = `${Math.round(22 * o.size)}px ${SERIF}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = color(a * 0.42);
      ctx.fillText(o.text!, 0, 0);
    },
    find: { text: () => pick("ABDEGKMQRSTW"), font: `bold 30px ${SERIF}`, cellW: 0, cellH: 32 },
    tile: { glyphs: LETTERS, font: `italic 12px ${SERIF}` },
  });
}
