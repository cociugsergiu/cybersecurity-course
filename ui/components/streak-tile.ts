import { streak } from "../app/state.js";

export function streakTile(): string {
  const { weeks, safe } = streak();
  const note = !weeks ? "log a session to light it" : safe ? "this week is done" : "study this week to keep it";
  return `<div class="tile streak"><small>Streak</small><b><span data-ticker="streak">${weeks}</span> <span class="muted">week${weeks === 1 ? "" : "s"}</span></b><small data-ticker="streak-note">${note}</small>
    <span class="flame" data-heat="${Math.min(5, weeks)}" data-state="${!weeks ? "out" : safe ? "lit" : "low"}" aria-hidden="true"></span></div>`;
}
