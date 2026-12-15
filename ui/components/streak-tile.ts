import { streak } from "../app/state.js";

export function streakTile(): string {
  const { weeks, safe } = streak();
  const note = !weeks ? "log a session to light it" : safe ? "this week is done" : "study this week to keep it";
  return `<div class="tile streak"><small>Streak</small><b><span data-ticker="streak">${weeks}</span> <span class="muted">week${weeks === 1 ? "" : "s"}</span></b><small data-ticker="streak-note">${note}</small>
    ${fire(Math.min(5, weeks), !weeks ? "out" : safe ? "lit" : "low")}</div>`;
}

/** The streak's fire: tongues of flame of different sizes and speeds around a bright core, a glow and rising sparks.
 *  More of it lights up as the streak grows (heat 1 to 5); "low" smoulders when this week still needs a session, and
 *  "out" leaves a cold ember. Drawn and moved in CSS (game.css). */
function fire(heat: number, state: string): string {
  const tongues = Array.from({ length: 7 }, (_, i) => `<i class="tg tg${i + 1}"></i>`).join("");
  const sparks = Array.from({ length: 5 }, (_, i) => `<b class="sp sp${i + 1}"></b>`).join("");
  return `<span class="fire" data-heat="${heat}" data-state="${state}" aria-hidden="true"><i class="glow"></i>${tongues}<i class="tg core"></i>${sparks}</span>`;
}
