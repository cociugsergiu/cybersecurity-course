// The portfolio has no place in the menu: it is opened from Lessons and Roadmap, where the work comes from.
import { state } from "../app/state.js";

export function portfolioLink(): string {
  const n = (state.progress?.portfolio ?? []).length;
  return `<a class="phlink" href="#portfolio"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/></svg><span>Portfolio${n ? ` <b>${n}</b>` : ""}</span></a>`;
}
