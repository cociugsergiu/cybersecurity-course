// The game layer: rank, finds and the way to the bonus labs. All of it is derived from the progress data.
import { capital, finds, ranks } from "../app/labels.js";
import { phaseDone, state } from "../app/state.js";
import { style, type RankInfo } from "../app/theme.js";
import { esc } from "./html.js";
import { icon } from "./icons.js";
import { motionOK } from "./motion.js";

// The rank rises each time a whole phase is behind you. The style draws the badge (app/theme.ts); this is the plain one.
export function rankLine(): string {
  const phases = state.course.phases, names = ranks();
  const finished = phases.filter((p: any) => phaseDone(p) >= p.sessions).length;
  // The next rank arrives with the last session of the first phase that is still unfinished.
  let upTo = 0, nextAt = 0, progress = 1;
  for (const p of phases) { upTo += p.sessions; if (phaseDone(p) < p.sessions) { nextAt = upTo; progress = phaseDone(p) / p.sessions; break; } }
  const top = names.length - 1, level = Math.min(finished, top);
  const info: RankInfo = { name: names[level], nextName: nextAt && level < top ? names[level + 1] : null, nextAt, level, top, progress };
  const drawn = style.rank?.(info) ?? {
    badge: `<span class="badge" data-ticker="rank">${esc(info.name)}</span>`,
    next: info.nextName ? `Next rank at session ${nextAt}: ${esc(info.nextName)}` : "Top rank reached",
  };
  const flags = Number(state.progress.flagsFound) || 0;
  return `<p class="rank">${drawn.badge}
    <span class="muted" data-ticker="rank-next">${drawn.next}</span>
    ${motionOK() || flags ? flagsLine(flags) : ""}</p>`;
}

// Every perLab() finds unlock a short bonus lab, built from past lessons and open gaps.
export const perLab = () => Number(state.bonus?.perLab) || 20;
export const labsUnlocked = () => Math.floor((Number(state.progress.flagsFound) || 0) / perLab());
// A lab is waiting when the finds unlocked one that is not built yet, or a built one is not finished.
const bonusWaiting = () => labsUnlocked() > (state.bonus?.labs.length ?? 0) || (state.bonus?.labs ?? []).some((l: any) => l.done < l.total);

function flagsLine(flags: number): string {
  const into = flags % perLab(), filled = Math.round((into / perLab()) * 12);
  return `<span class="flaggroup"><span class="muted flags has-ctip" tabindex="0" aria-describedby="flags-tip">${esc(capital(finds()))} found: <b data-flags>${flags}</b>
    <span class="ctip" role="tooltip" id="flags-tip">
      <span class="ctip-head">${esc(style.tip(finds()))}</span>
      <span>Now and then ${style.findLooks} surfaces in the page background. Click it before it fades to keep it.</span>
      <span>Every ${perLab()} ${esc(finds())} unlock a <b>bonus lab</b>: a quick mission built from your past lessons and open gaps, with a twist. Finish it to ${style.open} a true story from the history of ${esc(state.course.subject)}.</span>
      <span class="ctip-bar" aria-label="${into} of ${perLab()} ${esc(finds())} toward the next lab">[${"█".repeat(filled)}${"░".repeat(12 - filled)}] ${into}/${perLab()}</span>
    </span></span>
    ${bonusWaiting() ? `<a class="bonusbtn" href="#bonus">${icon(style.icon)}<span>Bonus lab ready</span></a>` : ""}</span>`;
}
