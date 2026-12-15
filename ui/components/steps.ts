// A list of steps with the one being worked on marked, and a way to keep a screen up to date while work goes on.
import { esc } from "./html.js";
import { icon } from "./icons.js";

export const stepList = (steps: { label: string; state: string }[]) =>
  `<ol class="progress" aria-live="polite">${steps.map((s) => `<li class="${esc(s.state)}"><span class="mark">${s.state === "done" ? icon("check") : ""}</span><span>${esc(s.label)}${s.state === "current" ? `<span class="dots" aria-hidden="true"></span>` : ""}</span></li>`).join("")}</ol>`;

let timer = 0;
/** Calls fn every few seconds until it returns false or another screen opens. */
export function poll(fn: () => Promise<boolean>) {
  clearTimeout(timer);
  const at = location.hash;
  const next = () => { timer = setTimeout(async () => { if (location.hash === at && await fn() && location.hash === at) next(); }, 2500); };
  next();
}
export const stopPolling = () => clearTimeout(timer);
