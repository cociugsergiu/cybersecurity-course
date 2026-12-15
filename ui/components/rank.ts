// The game layer: rank, finds and the way to the bonus labs. All of it is derived from the progress data.
import { phaseDone, state } from "../app/state.js";
import { esc } from "./html.js";
import { icon } from "./icons.js";
import { motionOK } from "./motion.js";

const RANKS = ["Newcomer", "Threat modeler", "Shell native", "Packet reader", "Web breaker", "Cipher smith", "Identity guard", "Machine whisperer",
  "Binary breaker", "Network cartographer", "Operator", "Detection engineer", "Cloud warden", "Risk translator", "Practitioner"];

// The rank rises each time a whole phase is behind you.
export function rankLine(): string {
  const phases = state.course.phases;
  const finished = phases.filter((p: any) => phaseDone(p) >= p.sessions).length;
  // The next rank arrives with the last session of the first phase that is still unfinished.
  let upTo = 0, nextAt = 0;
  for (const p of phases) { upTo += p.sessions; if (phaseDone(p) < p.sessions) { nextAt = upTo; break; } }
  const flags = Number(state.progress.flagsFound) || 0;
  return `<p class="rank"><span class="badge" data-ticker="rank">${esc(RANKS[Math.min(finished, RANKS.length - 1)])}</span>
    <span class="muted" data-ticker="rank-next">${nextAt ? `Next rank at session ${nextAt}: ${esc(RANKS[Math.min(finished + 1, RANKS.length - 1)])}` : "Top rank reached"}</span>
    ${motionOK() || flags ? flagsLine(flags) : ""}</p>`;
}

// Every perLab() finds unlock a short bonus lab, built from past lessons and open gaps.
export const perLab = () => Number(state.bonus?.perLab) || 20;
export const labsUnlocked = () => Math.floor((Number(state.progress.flagsFound) || 0) / perLab());
// A lab is waiting when the flags unlocked one that is not built yet, or a built one is not finished.
const bonusWaiting = () => labsUnlocked() > (state.bonus?.labs.length ?? 0) || (state.bonus?.labs ?? []).some((l: any) => l.done < l.total);

function flagsLine(flags: number): string {
  const into = flags % perLab(), filled = Math.round((into / perLab()) * 12);
  return `<span class="flaggroup"><span class="muted flags has-ctip" tabindex="0" aria-describedby="flags-tip">Flags found: <b data-flags>${flags}</b>
    <span class="ctip" role="tooltip" id="flags-tip">
      <span class="ctip-head">root@course:~$ man flags</span>
      <span>Now and then a <code>flag{…}</code> surfaces in the page background. Click it before it fades to capture it.</span>
      <span>Every ${perLab()} flags unlock a <b>bonus lab</b>: a quick mission built from your past lessons and open gaps, with a twist. Finish it to decrypt a true story from security history.</span>
      <span class="ctip-bar" aria-label="${into} of ${perLab()} flags toward the next lab">[${"█".repeat(filled)}${"░".repeat(12 - filled)}] ${into}/${perLab()}</span>
    </span></span>
    ${bonusWaiting() ? `<a class="bonusbtn" href="#bonus">${icon("flag")}<span>Bonus lab ready</span></a>` : ""}</span>`;
}
