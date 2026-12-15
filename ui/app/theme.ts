// Dresses the page for the open course. The five styles are designed: their style sheets (ui/themes/) fix lightness and
// contrast, and their scenes (ui/effects/) the background. A course chooses one and may turn its hue.
import { setScrambleGlyphs } from "../components/motion.js";
import { store } from "./browser-store.js";
import { esc } from "../components/html.js";
import { lab } from "../effects/lab.js";
import { manuscript } from "../effects/manuscript.js";
import type { Scene } from "../effects/scene.js";
import { useScene } from "../effects/stage.js";
import { studio } from "../effects/studio.js";
import { terminal } from "../effects/terminal.js";
import { workshop } from "../effects/workshop.js";

type Style = {
  scene: (texture: string[]) => Scene;
  /** Background hues of the first categories, as ordinary color-wheel degrees, when the course does not set its own. */
  hues: number[];
  /** First part of the path line above every page title. */
  root: string;
  icon: string;
  /** Head of the tooltip about hidden finds. */
  tip: (finds: string) => string;
  findLooks: string;
  sealed: string; opened: string; open: string;
  glyphs: string;
  /** Draws the rank badge and the line about the next rank. Leave it out for the plain pill. */
  rank?: (r: RankInfo) => { badge: string; next: string };
};
/** level counts finished phases; progress is how far the current phase is, 0 to 1. */
export type RankInfo = { name: string; nextName: string | null; nextAt: number; level: number; top: number; progress: number };
// Terminal: the rank is a user id on the course's machine. Every finished phase escalates it; the last one is root.
const handle = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function terminalRank(r: RankInfo) {
  const root = r.level >= r.top, uid = root ? 0 : 1000 + r.level, cells = 8, filled = root ? cells : Math.round(r.progress * cells);
  const badge = `<span class="badge term${root ? " root" : ""}" data-pulse aria-label="Rank ${r.level + 1} of ${r.top + 1}: ${esc(r.name)}">`
    + `<span aria-hidden="true"><span class="t-key">uid=</span>${uid}<span class="t-key">(</span><b data-ticker="rank">${esc(handle(r.name))}</b><span class="t-key">)</span>`
    + `<span class="t-priv">${"▰".repeat(filled)}<span class="t-off">${"▱".repeat(cells - filled)}</span></span><i class="t-cur">${root ? "#" : "$"}</i></span></span>`;
  const next = r.nextName ? `escalates at session ${r.nextAt} → <code>${esc(handle(r.nextName))}</code>` : "root shell obtained. Nothing left to escalate.";
  return { badge, next };
}

const PLAIN = { sealed: "Sealed fun fact", opened: "Fun fact unsealed", open: "unseal" };
const STYLES: Record<string, Style> = {
  terminal: { scene: terminal, hues: [225, 12, 160, 270, 45, 320], root: "~", icon: "flag", tip: (f) => `root@course:~$ man ${f}`, findLooks: "a <code>flag{…}</code>",
    sealed: "Encrypted fun fact", opened: "Fun fact decrypted", open: "decrypt", glyphs: "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&", rank: terminalRank },
  manuscript: { scene: manuscript, hues: [6, 215, 120, 290, 35, 180], root: "❧", icon: "feather", tip: (f) => `On ${f}`, findLooks: "a golden letter", ...PLAIN, glyphs: "abcdefghijklmnopqrstuvwxyz" },
  studio: { scene: studio, hues: [330, 200, 28, 265, 150, 0], root: "◐", icon: "leaf", tip: (f) => `About ${f}`, findLooks: "a small golden star", ...PLAIN, glyphs: "abcdefghijklmnopqrstuvwxyz●○◐" },
  lab: { scene: lab, hues: [188, 255, 140, 20, 310, 45], root: "∴", icon: "flask", tip: (f) => `Note on ${f}`, findLooks: "a golden specimen number", ...PLAIN, glyphs: "0123456789+−×÷=∑∫√πλ" },
  workshop: { scene: workshop, hues: [210, 24, 155, 345, 50, 265], root: "▦", icon: "gear", tip: (f) => `Job card: ${f}`, findLooks: "a golden token", ...PLAIN, glyphs: "0123456789/.×⌀" },
};

export let style: Style = STYLES.terminal;
/** Background hue of the nth category (from 1). */
let hues = style.hues;
export const hueOf = (cat: number) => hues[(Math.max(1, cat) - 1) % hues.length];

const root = document.documentElement;
// Steps around the color wheel, so a course with its own hue still gets categories that are easy to tell apart.
const STEPS = [0, 150, 75, 285, 215, 35];

let worn = "";
export function wear(theme: { style: string; hue: number | null; texture: string[] } | null) {
  const wanted = JSON.stringify(theme);
  if (wanted === worn) return;
  worn = wanted;
  const name = theme && Object.hasOwn(STYLES, theme.style) ? theme.style : "terminal";
  style = STYLES[name];
  root.dataset.style = name;
  const hue = theme?.hue ?? null;
  hues = hue == null ? style.hues : STEPS.map((s) => (hue + s) % 360);
  const tuned = hue == null ? null : hues.map((h) => Math.round(okHue(h)));
  if (!tuned) { delete root.dataset.tuned; for (let i = 1; i <= STEPS.length; i++) root.style.removeProperty(`--hue-${i}`); }
  else {
    root.dataset.tuned = "";
    tuned.forEach((h, i) => root.style.setProperty(`--hue-${i + 1}`, String(h)));
  }
  store("look", { style: name, hues: tuned }, true); // so boot.ts can dress the next page load before it paints
  setScrambleGlyphs(style.glyphs);
  useScene(style.scene(theme?.texture ?? []));
}

/** The OKLCH hue of an ordinary hue. OKLCH keeps lightness the same for every hue, which keeps text readable. */
function okHue(h: number): number {
  const channel = (n: number) => { const k = (n + h / 30) % 12, v = 0.5 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const r = channel(0), g = channel(8), b = channel(4);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return (Math.atan2(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * 180 / Math.PI + 360) % 360;
}
