// Visual effects for every screen except an open lesson. Decoration only: nothing here reads or changes course data.
//
// - A fixed canvas behind the page is filled with small, barely visible code characters.
// - A few "drops" fall through them, lighting characters as they pass.
// - A click on the bare background sends a ripple through the characters, coloring them for a moment.
// - The Sessions tile has its own rain, which gets denser, faster and warmer as sessions are completed.
// - When a session has just been completed, the background rains hard for two seconds.
// - Now and then a flag{...} appears among the characters for a few seconds; clicking it in time counts as a find.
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
let tile: { canvas: HTMLCanvasElement; heads: number[]; level: number } | null = null;
let running = false, frame = 0, last = 0, hueSeed = 150, dropHue = 150;
let burstUntil = 0;
let flag: Flag | null = null, nextFlagAt = 0;
let onFlagFound: (() => void) | null = null;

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
  lctx.fillStyle = darkScheme.matches ? "rgba(200,220,255,0.055)" : "rgba(20,40,80,0.05)";
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = grid[r][c];
    if (ch !== " ") lctx.fillText(ch, c * CELL_W, r * CELL_H);
  }
  sizeCanvas(bg, w, h);
  drops = [];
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
  for (const d of drops) {
    const head = Math.floor(d.row);
    for (let k = 0; k < d.len; k++) {
      const r = head - k;
      if (r < 0 || r >= rows) continue;
      const ch = grid[r][d.col];
      if (!ch || ch === " ") continue;
      ctx.fillStyle = `hsla(${dropHue}, 75%, ${light}%, ${(1 - k / d.len) * (k === 0 ? 0.55 : 0.28)})`;
      ctx.fillText(ch, d.col * CELL_W, r * CELL_H);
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

// The Sessions tile. level runs from 0 (nothing done) to 1 (course complete).
function drawTile(dt: number) {
  if (!tile) return;
  const { canvas, heads, level } = tile;
  const ctx = canvas.getContext("2d")!;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const tRows = Math.ceil(h / 11);
  // Each frame the old picture is dimmed a little, which is what gives the drops their tails.
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = `rgba(0,0,0,${0.1 + level * 0.1})`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  const hue = level < 0.5 ? 220 - level * 2 * 70 : 150 - (level - 0.5) * 2 * 105; // blue, then green, then gold
  const speed = 3 + level * 24; // rows per second
  const alpha = 0.3 + level * 0.6;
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
      ctx.fillText(RAIN[rnd(RAIN.length)], c * 9, row * 11);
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
  else if (drops.length < 7 && Math.random() < dt * 1.2) drops.push({ col: rnd(cols), row: -rnd(8), speed: 7 + Math.random() * 12, len: 8 + rnd(14) });
  // No flag while the learner is writing: it would pull the eye away from an answer in progress.
  if (!flag && now > nextFlagAt && !document.activeElement?.matches("textarea, input, select")) { placeFlag(now); nextFlagAt = now + 50_000 + rnd(70_000); }
  for (const d of drops) d.row += d.speed * dt;
  drops = drops.filter((d) => d.row - d.len < rows);
  drawBackground(now);
  drawTile(dt);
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
  if ((ev.target as HTMLElement).closest(".card, .tile, nav, a, button, input, textarea, select, label, summary")) return;
  hueSeed = (hueSeed + 47) % 360;
  ripples.push({ x: ev.clientX, y: ev.clientY, start: performance.now(), hue: hueSeed });
  if (ripples.length > 6) ripples.shift();
  start();
}

// Resizing fires many events in a row; rebuild once things have settled.
let resizeTimer = 0;
const onResize = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (!bg) return; buildBackground(); if (tile) sizeTile(tile.canvas); }, 150);
};
const onScheme = () => { if (bg) buildBackground(); };
const onReduced = () => {
  if (!bg) return;
  if (reduced.matches) { pause(); ripples = []; drops = []; flag = null; buildBackground(); } else start();
};
const wake = () => { if (bg) start(); };
const onVisibility = () => (document.hidden ? pause() : bg && start());

function sizeTile(canvas: HTMLCanvasElement) {
  const ctx = sizeCanvas(canvas, canvas.clientWidth, canvas.clientHeight);
  ctx.font = `10px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  if (tile) tile.heads = Array.from({ length: Math.ceil(canvas.clientWidth / 9) }, () => -1);
}

/** Turn the effects on. Safe to call on every render. */
export function fxToday(view: HTMLElement, done: number, total: number, hue = 150, flagFound: (() => void) | null = null) {
  dropHue = hue;
  onFlagFound = flagFound;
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
  tile = canvas ? { canvas, heads: [], level } : null;
  if (canvas) {
    sizeTile(canvas);
    canvas.parentElement!.dataset.level = String(Math.min(5, Math.floor(level * 6)));
  }
  start();
}

/** Turn the effects off, for a screen that should stay still. */
export function fxStop() {
  if (!bg) return;
  pause();
  document.removeEventListener("click", onClick);
  window.removeEventListener("resize", onResize);
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("focus", wake);
  document.removeEventListener("pointermove", wake);
  darkScheme.removeEventListener("change", onScheme);
  reduced.removeEventListener("change", onReduced);
  clearTimeout(resizeTimer);
  bg.remove();
  bg = null; layer = null; tile = null; ripples = []; drops = []; flag = null;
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
