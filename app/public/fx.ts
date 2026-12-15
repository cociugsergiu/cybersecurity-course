// Visual effects for every screen except an unfinished lesson. Decoration only: nothing here reads or changes course data.
//
// - A fixed canvas behind the page is filled with small, barely visible code characters.
// - A few "drops" fall through them, lighting characters as they pass.
// - A click on the bare background sends a ripple through the characters, coloring them for a moment.
// - The Sessions tile has its own rain, which gets denser, faster and warmer as sessions are completed.
// - On the Roadmap the same rain fills the page, and grows with each phase scrolled past.
// - When a session has just been completed, the background rains hard for two seconds.
// - Now and then a flag{...} appears among the characters for a few seconds; clicking it in time counts as a find.
// - Behind a finished lesson the characters flash on and off in random colors all over the page, for as long as it is open,
//   and around the cursor, where it crosses the bare background, they change and flicker.
//
// Everything is drawn on <canvas>, so the strict Content-Security-Policy (no inline styles) is untouched.
// People who ask their system for reduced motion get the still background and nothing that moves.

const CELL_W = 9, CELL_H = 15, FONT_PX = 11;
const SNIPPETS = [
  "if (!authorized(user, id)) return deny();", "SELECT name FROM users WHERE id = ?", "curl -sI https://target | grep -i strict",
  "chmod 600 ~/.ssh/id_ed25519", "0x7ffe 0x41414141 0xdeadbeef", "nmap -sV -p- 10.0.0.5", "const mac = hmac(key, msg);",
  "trust boundary -> validate()", "sha256(salt + password)", "GET /api/invoices/1337 HTTP/1.1", "ssh -L 8080:localhost:80 lab",
  "for (const b of buf) out ^= b;", "iptables -A INPUT -j DROP", "{ alg: \"none\" } // never", "mov rax, [rbp-0x8]", "tcp.flags.syn == 1",
  "least_privilege(role)", "01101000 01100001 01100011 01101011", "openssl s_client -connect host:443", "grep -r \"password\" .",
  "Content-Security-Policy: default-src 'self'", "strace -f ./a.out", "jwt.verify(token, publicKey)", "ps aux | grep root", "xor eax, eax",
];
const RAIN = "01<>{}[]()/\\=+-*#$%&;:_|ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ";

type Ripple = { x: number; y: number; start: number; hue: number };
type Drop = { col: number; row: number; speed: number; len: number };
type Flag = { col: number; row: number; text: string; from: number; until: number };
type Spark = { col: number; row: number; start: number; life: number; hue: number; glitch?: number; grey?: boolean }; // glitch: the cell cycles through random characters; grey: in the background's own grey
const FLAG_MS = 8000;

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const rnd = (n: number) => Math.floor(Math.random() * n);

let bg: HTMLCanvasElement | null = null;
let layer: HTMLCanvasElement | null = null; // the still characters, drawn once per size
let grid: string[] = [];
let cols = 0, rows = 0;
let ripples: Ripple[] = [];
let drops: Drop[] = [];
// A rain of characters: the Sessions tile, or the whole page on the Roadmap. level runs from 0 to 1; it eases toward target.
type Rain = { canvas: HTMLCanvasElement; heads: number[]; level: number; target: number; cw: number; ch: number; font: number; strength: number };
let tile: Rain | null = null;
// The Roadmap: the background's own drops, more and faster with every phase scrolled past. null on other pages.
let pageLevel: number | null = null, pageNow = 0;
let running = false, frame = 0, last = 0, hueSeed = 150, dropHue = 150;
let burstUntil = 0;
let flag: Flag | null = null, nextFlagAt = 0;
let onFlagFound: (() => void) | null = null;
let celebrate = false;
let sparks: Spark[] = [];
let pointer = { x: 0, y: 0, moved: false };

function sizeCanvas(c: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  // Sharp on a laptop screen, but never more than about six million pixels: on a very large window a full-resolution
  // canvas would cost a lot of memory and drawing time for something that is only decoration.
  const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(6_000_000 / Math.max(1, w * h)));
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = `${FONT_PX}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  ctx.textBaseline = "top";
  return ctx;
}

// The color of the background's characters, shared by the layer and the cursor scramble so they always match.
const GREY = () => (darkScheme.matches ? "rgba(200,220,255,0.055)" : "rgba(20,40,80,0.05)");

function buildBackground() {
  if (!bg) return;
  const w = window.innerWidth, h = window.innerHeight;
  cols = Math.ceil(w / CELL_W);
  rows = Math.ceil(h / CELL_H);
  grid = [];
  for (let r = 0; r < rows; r++) {
    let line = " ".repeat(rnd(12));
    while (line.length < cols) line += SNIPPETS[rnd(SNIPPETS.length)] + " ".repeat(2 + rnd(8));
    grid.push(line.slice(0, cols));
  }
  layer = document.createElement("canvas");
  const lctx = sizeCanvas(layer, w, h);
  lctx.fillStyle = GREY();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = grid[r][c];
    if (ch !== " ") lctx.fillText(ch, c * CELL_W, r * CELL_H);
  }
  sizeCanvas(bg, w, h);
  drops = [];
  sparks = []; // their cells belonged to the old grid
  drawBackground(performance.now());
}

function drawBackground(now: number) {
  if (!bg || !layer) return;
  const ctx = bg.getContext("2d")!;
  const w = window.innerWidth, h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(layer, 0, 0, w, h);
  const light = darkScheme.matches ? 62 : 38;

  // Falling drops: a bright head and a fading tail of the characters already on the page.
  // Drawn shade by shade (12 steps down the tail) so the color is set a dozen times a frame, not once per character:
  // the Roadmap can have hundreds of drops at once.
  const STEPS = 12;
  for (let step = 0; step < STEPS; step++) {
    ctx.fillStyle = `hsla(${dropHue}, 75%, ${light}%, ${step === 0 ? 0.55 : (1 - step / STEPS) * 0.28})`;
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
      ctx.fillStyle = GREY();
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

  // A hidden flag: fades in, holds, fades out.
  if (flag) {
    const age = now - flag.from, left = flag.until - now;
    const a = Math.max(0, Math.min(1, age / 600, left / 900));
    ctx.clearRect(flag.col * CELL_W - 2, flag.row * CELL_H - 1, flag.text.length * CELL_W + 4, CELL_H + 1);
    ctx.fillStyle = `hsla(45, 95%, ${darkScheme.matches ? 62 : 36}%, ${a * (0.75 + 0.25 * Math.sin(now / 160))})`;
    for (let i = 0; i < flag.text.length; i++) ctx.fillText(flag.text[i], (flag.col + i) * CELL_W, flag.row * CELL_H);
    if (left <= 0) flag = null;
  }

  // Ripples: a ring that travels outward and leaves a short wake behind it.
  const reach = Math.hypot(w, h);
  for (const rp of ripples) {
    const radius = ((now - rp.start) / 1000) * 460;
    const fade = Math.max(0, 1 - radius / reach) ** 1.4;
    const outer = 26, wake = 170;
    const c0 = Math.max(0, Math.floor((rp.x - radius - outer) / CELL_W)), c1 = Math.min(cols - 1, Math.ceil((rp.x + radius + outer) / CELL_W));
    const r0 = Math.max(0, Math.floor((rp.y - radius - outer) / CELL_H)), r1 = Math.min(rows - 1, Math.ceil((rp.y + radius + outer) / CELL_H));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const ch = grid[r][c];
      if (ch === " ") continue;
      const d = Math.hypot(c * CELL_W + CELL_W / 2 - rp.x, r * CELL_H + CELL_H / 2 - rp.y) - radius;
      const strength = d > 0 ? 1 - d / outer : 1 + d / wake;
      if (strength <= 0) continue;
      ctx.fillStyle = `hsla(${(rp.hue + radius * 0.22) % 360}, 85%, ${light}%, ${Math.min(1, strength * strength * fade * 1.15)})`;
      ctx.fillText(ch, c * CELL_W, r * CELL_H);
    }
  }
  ripples = ripples.filter((rp) => ((now - rp.start) / 1000) * 460 - 170 < reach);
}

// level 0 is a slow blue drizzle, level 1 a fast golden downpour.
function drawRain(rain: Rain | null, dt: number) {
  if (!rain) return;
  rain.level += (rain.target - rain.level) * Math.min(1, dt * 1.5);
  const { canvas, heads, level, cw, ch } = rain;
  const ctx = canvas.getContext("2d")!;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const tRows = Math.ceil(h / ch);
  // Each frame the old picture is dimmed a little, which is what gives the drops their tails.
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = `rgba(0,0,0,${0.1 + level * 0.1})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  const hue = level < 0.5 ? 220 - level * 2 * 70 : 150 - (level - 0.5) * 2 * 105; // blue, then green, then gold
  const speed = 3 + level * 24; // rows per second
  const alpha = (0.3 + level * 0.6) * rain.strength;
  const light = darkScheme.matches ? 64 : 40;
  for (let c = 0; c < heads.length; c++) {
    if (heads[c] < 0) {
      // An idle column starts a drop now and then; far more often at a high level.
      if (Math.random() < dt * (0.05 + level * 2.2)) heads[c] = 0;
      continue;
    }
    const before = Math.floor(heads[c]);
    heads[c] += speed * dt * (0.6 + ((c * 7) % 5) / 6);
    const row = Math.floor(heads[c]);
    if (row !== before) {
      ctx.fillStyle = `hsla(${hue + ((c * 13) % 30) - 15}, 85%, ${light}%, ${alpha})`;
      ctx.fillText(RAIN[rnd(RAIN.length)], c * cw, row * ch);
    }
    if (row > tRows) heads[c] = -1;
  }
}

function tick(now: number) {
  if (!running) return;
  frame = requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000);
  if (dt < 1 / 40) return; // about 30 frames a second is plenty for this
  last = now;
  const burst = now < burstUntil;
  if (burst) { for (let i = 0; i < 4 && drops.length < 90; i++) drops.push({ col: rnd(cols), row: -rnd(10), speed: 26 + Math.random() * 30, len: 10 + rnd(16) }); }
  else if (pageLevel == null) { if (drops.length < 7 && Math.random() < dt * 1.2) drops.push({ col: rnd(cols), row: -rnd(8), speed: 7 + Math.random() * 12, len: 8 + rnd(14) }); }
  else {
    // The same drops as every page, only more of them, faster and longer. k is squared, so the last phases pour.
    pageNow += (pageLevel - pageNow) * Math.min(1, dt * 1.5);
    const k = pageNow * pageNow;
    const most = 7 + Math.round(pageNow * 40 + k * 400);
    const rate = 1.2 + pageNow * 20 + k * 300; // new drops a second
    for (let n = Math.floor(rate * dt + Math.random()); n > 0 && drops.length < most; n--) {
      drops.push({ col: rnd(cols), row: -rnd(8), speed: (7 + Math.random() * 12) * (1 + pageNow * 0.8 + k * 1.6), len: 8 + rnd(14) + Math.round(k * 10) });
    }
  }
  sparks = sparks.filter((s) => now - s.start < s.life);
  if (!celebrate && pointer.moved) {
    // Any page with the background: only the grey characters already there scramble, blank cells stay blank.
    pointer.moved = false;
    for (let i = 0, tries = 0; i < 10 && tries < 40; tries++) {
      const a = Math.random() * Math.PI * 2, d = 70 * Math.sqrt(Math.random()) * Math.random();
      const col = Math.floor((pointer.x + Math.cos(a) * d * 1.4) / CELL_W), row = Math.floor((pointer.y + Math.sin(a) * d) / CELL_H);
      if (grid[row]?.[col] && grid[row][col] !== " ") { sparks.push({ col, row, start: now, life: 350 + rnd(450), hue: 0, glitch: rnd(RAIN.length), grey: true }); i++; }
    }
  }
  if (celebrate) {
    // About one cell in eight lights up each second, whatever the window size.
    const want = Math.min(320, Math.ceil(cols * rows * 0.12 * dt));
    for (let i = 0, tries = 0; i < want && tries < want * 4; tries++) {
      const col = rnd(cols), row = rnd(rows);
      if (grid[row]?.[col] && grid[row][col] !== " ") { sparks.push({ col, row, start: now - rnd(120), life: 350 + rnd(650), hue: rnd(360) }); i++; }
    }
    // Around the cursor, cells (blank ones too) scramble for a moment, most of them close to it.
    if (pointer.moved) {
      pointer.moved = false;
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2, d = 75 * Math.sqrt(Math.random()) * Math.random();
        const col = Math.floor((pointer.x + Math.cos(a) * d * 1.4) / CELL_W), row = Math.floor((pointer.y + Math.sin(a) * d) / CELL_H);
        if (col >= 0 && col < cols && row >= 0 && row < rows) sparks.push({ col, row, start: now, life: 300 + rnd(500), hue: rnd(360), glitch: rnd(RAIN.length) });
      }
    }
  }
  // No flag while the learner is writing, and none behind a lesson: it would pull the eye away from an answer in progress.
  if (!celebrate && !flag && now > nextFlagAt && !document.activeElement?.matches("textarea, input, select")) { placeFlag(now); nextFlagAt = now + 50_000 + rnd(70_000); }
  for (const d of drops) d.row += d.speed * dt;
  drops = drops.filter((d) => d.row - d.len < rows);
  drawBackground(now);
  drawRain(tile, dt);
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

// Put a flag where the bare page shows through, so it is never hidden behind a card.
function placeFlag(now: number) {
  const text = `flag{${Math.random().toString(16).slice(2, 8)}}`;
  for (let tries = 0; tries < 30; tries++) {
    const col = rnd(Math.max(1, cols - text.length - 2)) + 1, row = rnd(Math.max(1, rows - 2)) + 1;
    const y = row * CELL_H + CELL_H / 2;
    const clear = [col, col + text.length].every((c) => bare(c * CELL_W, y));
    if (clear) { flag = { col, row, text, from: now, until: now + FLAG_MS }; return; }
  }
}

function onClick(ev: MouseEvent) {
  if (!bg || reduced.matches) return;
  if (flag) {
    const x0 = flag.col * CELL_W - 6, y0 = flag.row * CELL_H - 6;
    // The page may have scrolled or changed since the flag was placed: it only counts while nothing covers the spot.
    if (ev.clientX >= x0 && ev.clientX <= x0 + flag.text.length * CELL_W + 12 && ev.clientY >= y0 && ev.clientY <= y0 + CELL_H + 12 && bare(ev.clientX, ev.clientY)) {
      flag = null;
      ripples.push({ x: ev.clientX, y: ev.clientY, start: performance.now(), hue: 45 });
      onFlagFound?.();
      return;
    }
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
  resizeTimer = setTimeout(() => { if (!bg) return; buildBackground(); sizeRain(tile); }, 150);
};
const onScheme = () => { if (bg) buildBackground(); };
const onReduced = () => {
  if (!bg) return;
  if (reduced.matches) { pause(); ripples = []; drops = []; sparks = []; flag = null; buildBackground(); } else start();
};
const wake = () => { if (bg) start(); };
// Only the bare background reacts to the cursor: over the lesson, a card or the menu nothing happens.
const onPointer = (ev: PointerEvent) => {
  if ((ev.target as HTMLElement).closest?.(".card, .tile, nav, .sheet, a, button, input, textarea, select, label")) return;
  pointer = { x: ev.clientX, y: ev.clientY, moved: true };
};
const onVisibility = () => (document.hidden ? pause() : bg && start());

function sizeRain(rain: Rain | null) {
  if (!rain) return;
  const ctx = sizeCanvas(rain.canvas, rain.canvas.clientWidth, rain.canvas.clientHeight);
  ctx.font = `${rain.font}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  rain.heads = Array.from({ length: Math.ceil(rain.canvas.clientWidth / rain.cw) }, () => -1);
}

/** The Roadmap: from 0 to 1, how heavily the background's own drops fall; null puts them back to normal. */
export function fxPageRain(level: number | null) {
  if (level == null || !bg) { pageLevel = null; pageNow = 0; return; }
  if (pageLevel == null) pageNow = level; // arriving on the page: start at the right strength
  pageLevel = Math.max(0, Math.min(1, level));
  start();
}

/** Turn the effects on. Safe to call on every render. party: the flashing background of a finished lesson. */
export function fxToday(view: HTMLElement, done: number, total: number, hue = 150, flagFound: (() => void) | null = null, party = false) {
  dropHue = hue;
  onFlagFound = flagFound;
  celebrate = party;
  if (!party) sparks = [];
  clearTimeout(fadeTimer);
  bg?.classList.remove("fading");
  if (party) flag = null;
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
    buildBackground();
    // With ?preview in the address the first flag shows up almost at once, to try the effect out.
    nextFlagAt = performance.now() + (location.search.includes("preview") ? 1500 : 20_000 + rnd(25_000));
  }
  // ?preview=120 in the address shows how the tile will look after 120 sessions, without touching any data.
  const preview = Number(new URLSearchParams(location.search).get("preview"));
  const level = Math.max(0, Math.min(1, (preview > 0 ? preview : done) / Math.max(1, total)));
  const canvas = view.querySelector<HTMLCanvasElement>("canvas.rain");
  tile = canvas ? { canvas, heads: [], level, target: level, cw: 9, ch: 11, font: 10, strength: 1 } : null;
  if (canvas) {
    sizeRain(tile);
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
  bg = null; layer = null; tile = null; pageLevel = null; ripples = []; drops = []; sparks = []; flag = null; celebrate = false;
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
