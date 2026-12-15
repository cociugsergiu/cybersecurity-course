// A console that keeps working while something is built. It is a show, not a progress report: the server sends no steps,
// so nothing here says "done" or fills up. The lines name what the work really starts from, then turn to playful noise.
// The honest part, what is happening and for how long, is the status line next to it, which screen readers hear instead.
import { style } from "../app/theme.js";
import { motionOK } from "./motion.js";

const LINES = 8, TICK = 40;
const CHORES = ["shuffling the clues", "planting red herrings", "oiling the locks", "sharpening the questions", "hiding the answers",
  "rolling for a twist", "sealing the fun fact", "testing the trapdoor", "bribing the narrator", "dusting for fingerprints"];
const any = <T>(list: ArrayLike<T>): T => list[Math.floor(Math.random() * list.length)];
const hex = (n: number) => Array.from({ length: n }, () => any("0123456789abcdef")).join("");

/** One more line of noise: a memory dump, a chore, or a piece of the material being scrambled. */
function noise(material: string[]): string {
  const roll = Math.random();
  if (roll < 0.45) return `0x${hex(4)}  ${Array.from({ length: 8 }, () => hex(2)).join(" ")}  ${Array.from({ length: 8 }, () => any(style.glyphs)).join("")}`;
  if (roll < 0.75 || !material.length) return `> ${any(CHORES)}…`;
  return `mix ${hex(6)} <- ${any(material)}`;
}

/** Runs in box until the returned stop is called or the box leaves the page. Without motion the box stays empty. */
export function buildConsole(box: HTMLElement, what: string, sources: { kind: string; name: string }[]): () => void {
  if (!motionOK()) return () => {};
  const head = document.createElement("p"), log = document.createElement("div");
  head.className = "bc-head";
  head.textContent = style.run(what);
  log.className = "bc-log";
  box.replaceChildren(head, log);
  box.hidden = false;
  const names = sources.map((s) => s.name), queue = sources.map((s) => `read ${s.kind}: ${s.name}`);
  let line: HTMLElement | null = null, text = "", at = 0, rest = 6;
  const timer = setInterval(() => {
    if (!box.isConnected || !motionOK()) { stop(); return; }
    if (rest > 0) { rest--; return; }
    if (!line) {
      line = document.createElement("p");
      text = queue.shift() ?? noise(names);
      at = 0;
      log.append(line);
      while (log.childElementCount > LINES) log.firstElementChild!.remove();
    }
    // The line settles from the left; a few characters ahead of it are still scrambled.
    at += Math.max(2, Math.ceil(text.length / 16));
    const ahead = [...text.slice(at, at + 12)].map((c) => (c === " " ? c : any(style.glyphs))).join("");
    line.textContent = text.slice(0, at) + ahead;
    if (at >= text.length) { line = null; rest = 2 + Math.floor(Math.random() * 9); }
  }, TICK);
  const stop = () => { clearInterval(timer); box.replaceChildren(); box.hidden = true; };
  return stop;
}
