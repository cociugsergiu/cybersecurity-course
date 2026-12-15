// Terminal: small, barely visible code characters fill the page.
// Drops fall through them and light them up; a ripple colors them; the cursor scrambles the ones near it; behind a
// finished lesson they flash on and off in random colors.
import { pick, RING_EDGE, RING_SPEED, RING_WAKE, ringAt, rnd, sizeCanvas, type Scene } from "./scene.js";

const CELL_W = 9, CELL_H = 15;
const FONT = `11px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
const RAIN = "01<>{}[]()/\\=+-*#$%&;:_|ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ";

type Drop = { col: number; row: number; speed: number; len: number };
// glitch: the cell cycles through random characters; grey: in the background's own grey
type Spark = { col: number; row: number; start: number; life: number; hue: number; glitch?: number; grey?: boolean };

// The color of the still characters, shared with the cursor scramble so they always match.
const grey = (dark: boolean) => (dark ? "rgba(200,220,255,0.055)" : "rgba(20,40,80,0.085)"); // light paper needs a little more ink

export function terminal(snippets: string[]): Scene {
  const lines = snippets.length ? snippets : ["while (learning) { practice(); review(); }", "read -> try -> check -> repeat"];
  let layer: HTMLCanvasElement | null = null; // the still characters, drawn once per size
  let grid: string[] = [], cols = 0, rows = 0;
  let drops: Drop[] = [], sparks: Spark[] = [];
  const filled = (col: number, row: number) => grid[row]?.[col] && grid[row][col] !== " ";

  /** Adds up to n sparks on characters around a point, most of them close to it. */
  const around = (p: { x: number; y: number }, n: number, reach: number, blanksToo: boolean, make: (col: number, row: number) => Spark) => {
    for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
      const a = Math.random() * Math.PI * 2, d = reach * Math.sqrt(Math.random()) * Math.random();
      const col = Math.floor((p.x + Math.cos(a) * d * 1.4) / CELL_W), row = Math.floor((p.y + Math.sin(a) * d) / CELL_H);
      if (blanksToo ? col >= 0 && col < cols && row >= 0 && row < rows : filled(col, row)) { sparks.push(make(col, row)); i++; }
    }
  };

  return {
    find: { text: () => `flag{${Math.random().toString(16).slice(2, 8)}}`, font: FONT, cellW: CELL_W, cellH: CELL_H },
    tile: { glyphs: RAIN, font: FONT.replace("11px", "10px") },
    still() { drops = []; sparks = []; },

    build(w, h, dark) {
      cols = Math.ceil(w / CELL_W);
      rows = Math.ceil(h / CELL_H);
      grid = [];
      for (let r = 0; r < rows; r++) {
        let line = " ".repeat(rnd(12));
        while (line.length < cols) line += pick(lines) + " ".repeat(2 + rnd(8));
        grid.push(line.slice(0, cols));
      }
      layer = document.createElement("canvas");
      const ctx = sizeCanvas(layer, w, h);
      ctx.font = FONT;
      ctx.fillStyle = grey(dark);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (grid[r][c] !== " ") ctx.fillText(grid[r][c], c * CELL_W, r * CELL_H);
      drops = [];
      sparks = []; // their cells belonged to the old grid
    },

    step({ now, dt, burst, level, celebrate, pointer }) {
      if (burst) { for (let i = 0; i < 4 && drops.length < 90; i++) drops.push({ col: rnd(cols), row: -rnd(10), speed: 26 + Math.random() * 30, len: 10 + rnd(16) }); }
      else if (level == null) { if (drops.length < 7 && Math.random() < dt * 1.2) drops.push({ col: rnd(cols), row: -rnd(8), speed: 7 + Math.random() * 12, len: 8 + rnd(14) }); }
      else {
        // The same drops as every page, only more of them, faster and longer. k is squared, so the last phases pour.
        const k = level * level, most = 7 + Math.round(level * 40 + k * 400), rate = 1.2 + level * 20 + k * 300; // rate: new drops a second
        for (let n = Math.floor(rate * dt + Math.random()); n > 0 && drops.length < most; n--) {
          drops.push({ col: rnd(cols), row: -rnd(8), speed: (7 + Math.random() * 12) * (1 + level * 0.8 + k * 1.6), len: 8 + rnd(14) + Math.round(k * 10) });
        }
      }
      for (const d of drops) d.row += d.speed * dt;
      drops = drops.filter((d) => d.row - d.len < rows);

      sparks = sparks.filter((s) => now - s.start < s.life && (celebrate || s.grey));
      if (celebrate) {
        // About one cell in eight lights up each second, whatever the window size.
        const want = Math.min(320, Math.ceil(cols * rows * 0.12 * dt));
        for (let i = 0, tries = 0; i < want && tries < want * 4; tries++) {
          const col = rnd(cols), row = rnd(rows);
          if (filled(col, row)) { sparks.push({ col, row, start: now - rnd(120), life: 350 + rnd(650), hue: rnd(360) }); i++; }
        }
        if (pointer) around(pointer, 14, 75, true, (col, row) => ({ col, row, start: now, life: 300 + rnd(500), hue: rnd(360), glitch: rnd(RAIN.length) }));
      } else if (pointer) {
        // On any other page only the grey characters already there scramble; blank cells stay blank.
        around(pointer, 10, 70, false, (col, row) => ({ col, row, start: now, life: 350 + rnd(450), hue: 0, glitch: rnd(RAIN.length), grey: true }));
      }
    },

    draw(ctx, m) {
      const { now, w, h, dark, ripples } = m;
      if (!layer) return;
      ctx.drawImage(layer, 0, 0, w, h);
      ctx.font = FONT;
      const light = dark ? 62 : 38;

      // Falling drops: a bright head and a fading tail of the characters already on the page.
      // Drawn shade by shade (12 steps down the tail) so the color is set a dozen times a frame, not once per character:
      // the Roadmap can have hundreds of drops at once.
      const STEPS = 12;
      for (let step = 0; step < STEPS; step++) {
        ctx.fillStyle = `hsla(${m.hue}, 75%, ${light}%, ${(step === 0 ? 0.55 : (1 - step / STEPS) * 0.28) * (dark ? 1 : 1.25)})`;
        for (const d of drops) {
          const head = Math.floor(d.row);
          const k0 = step === 0 ? 0 : Math.max(1, Math.ceil((step * d.len) / STEPS)), k1 = step === 0 ? 1 : Math.ceil(((step + 1) * d.len) / STEPS);
          for (let k = k0; k < k1; k++) {
            const r = head - k;
            if (r < 0 || r >= rows) continue;
            const ch = grid[r][d.col];
            if (!ch || ch === " ") continue;
            ctx.fillText(ch, d.col * CELL_W, r * CELL_H);
          }
        }
      }

      // A finished lesson: characters light up anywhere, in any color, and go dark again.
      for (const s of sparks) {
        const t = (now - s.start) / s.life;
        if (t < 0 || t > 1 || s.row >= rows || s.col >= cols) continue;
        if (s.grey) {
          // The plain background under the cursor: its own grey characters scramble, in exactly the same grey, then settle back.
          ctx.clearRect(s.col * CELL_W, s.row * CELL_H, CELL_W, CELL_H);
          ctx.fillStyle = grey(dark);
          ctx.fillText(t > 0.85 ? grid[s.row][s.col] : RAIN[(s.glitch! + Math.floor((now - s.start) / 70)) % RAIN.length], s.col * CELL_W, s.row * CELL_H);
        } else if (s.glitch == null) {
          ctx.fillStyle = `hsla(${s.hue}, 90%, ${light}%, ${Math.sin(Math.PI * t) * 0.75})`;
          ctx.fillText(grid[s.row][s.col], s.col * CELL_W, s.row * CELL_H);
        } else {
          // A new character every 60 ms, drawn over a cleared cell so it never mixes with the one underneath.
          ctx.clearRect(s.col * CELL_W, s.row * CELL_H, CELL_W, CELL_H);
          ctx.fillStyle = `hsla(${(s.hue + (now - s.start) * 0.4) % 360}, 95%, ${light + 6}%, ${Math.min(1, (1 - t) * 1.4) * 0.9})`;
          ctx.fillText(RAIN[(s.glitch + Math.floor((now - s.start) / 60)) % RAIN.length], s.col * CELL_W, s.row * CELL_H);
        }
      }

      // Ripples: a ring that travels outward and leaves a short wake behind it.
      for (const rp of ripples) {
        const radius = ((now - rp.start) / 1000) * RING_SPEED, outer = radius + RING_EDGE, inner = radius - RING_WAKE;
        const c0 = Math.max(0, Math.floor((rp.x - outer) / CELL_W)), c1 = Math.min(cols - 1, Math.ceil((rp.x + outer) / CELL_W));
        const r0 = Math.max(0, Math.floor((rp.y - outer) / CELL_H)), r1 = Math.min(rows - 1, Math.ceil((rp.y + outer) / CELL_H));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
          if (grid[r][c] === " ") continue;
          const d = Math.hypot(c * CELL_W + CELL_W / 2 - rp.x, r * CELL_H + CELL_H / 2 - rp.y);
          const strength = d < inner || d > outer ? 0 : ringAt(rp, m, d);
          if (!strength) continue;
          ctx.fillStyle = `hsla(${(rp.hue + radius * 0.22) % 360}, 85%, ${light}%, ${strength})`;
          ctx.fillText(grid[r][c], c * CELL_W, r * CELL_H);
        }
      }
    },
  };
}
