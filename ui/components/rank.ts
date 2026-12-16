// The game layer: rank, finds and the way to the bonus labs. All of it is derived from the progress data.
import { find, finds, ranks } from "../app/labels.js";
import { phaseDone, state } from "../app/state.js";
import { esc } from "./html.js";
import { icon } from "./icons.js";
import { findButtons } from "./accessibility.js";
import { findWaiting } from "../effects/stage.js";

/** level counts finished phases; progress is how far the current phase is, 0 to 1. */
type RankInfo = { name: string; level: number; top: number; progress: number };
// A calm badge with a little of the console in it. It says plainly that this is a rank and which one, and its bar fills
// as the current phase is done; every finished phase brings the next rank, the last one is Root.
function badge(r: RankInfo) {
  const top = r.level >= r.top, cells = 8, filled = top ? cells : Math.round(r.progress * cells);
  const toNext = top ? "" : `, ${Math.round(r.progress * 100)}% of the way to the next`;
  return `<span class="badge term${top ? " root" : ""}" data-pulse aria-label="Rank ${r.level + 1} of ${r.top + 1}: ${esc(r.name)}${toNext}">`
    + `<span aria-hidden="true"><span class="t-key">Rank ${r.level + 1}</span><b data-ticker="rank">${esc(r.name)}</b>`
    + `<span class="t-priv">${"▰".repeat(filled)}<span class="t-off">${"▱".repeat(cells - filled)}</span></span></span></span>`;
}
const tipHead = (about: string) => `<span class="ctip-head">${esc(`root@course:~$ man ${about}`)}</span>`;

// The rank rises each time a whole phase is behind you.
export function rankLine(): string {
  const phases = state.course.phases, names = ranks();
  const finished = phases.filter((p: any) => phaseDone(p) >= p.sessions).length;
  // The next rank arrives with the last session of the first phase that is still unfinished.
  let upTo = 0, nextAt = 0, progress = 1;
  for (const p of phases) { upTo += p.sessions; if (phaseDone(p) < p.sessions) { nextAt = upTo; progress = phaseDone(p) / p.sessions; break; } }
  const top = names.length - 1, level = Math.min(finished, top);
  const nextName = nextAt && level < top ? names[level + 1] : null;
  const next = nextName ? `Next rank: <b>${esc(nextName)}</b>, at session ${nextAt}.` : "Top rank reached. Well done.";
  const flags = Number(state.progress.flagsFound) || 0;
  return `<p class="rank"><span class="rankbadge has-ctip" tabindex="0" aria-describedby="rank-tip">${badge({ name: names[level], level, top, progress })}
    <span class="ctip start" role="tooltip" id="rank-tip">
      ${tipHead("ranks")}
      <span>${next}</span>
      <span>Your rank rises each time you finish a whole phase.</span>
    </span></span>
    ${flagsLine(flags)}</p>`;
}

// Every perLab() finds unlock a short bonus lab, built from past lessons and open gaps.
export const perLab = () => Number(state.bonus?.perLab) || 20;
export const labsUnlocked = () => Math.floor((Number(state.progress.flagsFound) || 0) / perLab());
// A lab is waiting when the finds unlocked one that is not built yet, or a built one is not finished.
const bonusWaiting = () => labsUnlocked() > (state.bonus?.labs.length ?? 0) || (state.bonus?.labs ?? []).some((l: any) => l.done < l.total);

function flagsLine(flags: number): string {
  const into = flags % perLab(), filled = Math.round((into / perLab()) * 12);
  return `<span class="flaggroup"><span class="muted flags has-ctip" tabindex="0" aria-describedby="flags-tip"><b>${flags}</b> ${esc(flags === 1 ? find() : finds())}
    <span class="ctip" role="tooltip" id="flags-tip">
      ${tipHead(finds())}
      <span>Now and then a <code>flag{…}</code> surfaces in the page background. ${findButtons() ? "Click it, or the button that appears here, to keep it. The button waits until you do." : "Click it before it fades to keep it. Settings can add a button for it."}</span>
      <span>Every ${perLab()} ${esc(finds())} unlock a <b>bonus lab</b>: a quick mission built from your past lessons and open gaps, with a twist. Finish it to decrypt a true story from the history of ${esc(state.course.subject)}.</span>
      <span class="ctip-bar" aria-label="${into} of ${perLab()} ${esc(finds())} toward the next lab">[${"█".repeat(filled)}${"░".repeat(12 - filled)}] ${into}/${perLab()}</span>
    </span></span>
    <span class="findslot" data-find-slot>${findButton()}</span>
    ${bonusWaiting() ? `<a class="bonusbtn" href="#bonus">${icon("flag")}<span>Bonus lab</span></a>` : ""}</span>`;
}

/** The button for a find that has turned up (effects/stage.ts): the way to take it without chasing the glint. Only for
 *  learners who asked for it, or who have motion reduced (accessibility.ts). */
export const findButton = () => findWaiting() && findButtons()
  ? `<button type="button" class="quiet findbtn" data-take-find>${icon("flag")}<span>Collect this ${esc(find())}</span></button>` : "";

// Every tooltip (.ctip) can be put away with Escape, and stays away until the pointer and the focus have both left
// its element. Hovering the tooltip itself keeps it open (tooltip.css), so it can be read at any zoom. A tooltip counts
// as open while it is visible, which includes the moment it lingers after the pointer leaves. Escape that puts a
// tooltip away does nothing else: the menu or the chat behind it stays open (hence the capture on window).
const TIP_HOSTS = ".has-ctip, nav a, .navtoggle";
const tipShown = (host: HTMLElement) => {
  const tip = host.querySelector<HTMLElement>(":scope > .ctip");
  // Visible and drawn: on a phone the menu's tooltips are display:none while their style still says visible.
  return Boolean(tip) && getComputedStyle(tip!).visibility === "visible" && tip!.getClientRects().length > 0;
};
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  let dismissed = false;
  document.querySelectorAll<HTMLElement>(TIP_HOSTS).forEach((host) => {
    if (host.classList.contains("tip-off") || !tipShown(host)) return;
    dismissed = true;
    host.classList.add("tip-off");
    const back = () => setTimeout(() => {
      if (host.matches(":hover, :focus-within")) return;
      host.classList.remove("tip-off");
      host.removeEventListener("pointerleave", back);
      host.removeEventListener("focusout", back);
    });
    host.addEventListener("pointerleave", back);
    host.addEventListener("focusout", back);
    // Already left (the tooltip was only lingering): it comes back the next time it is wanted.
    back();
  });
  if (dismissed) e.stopPropagation();
}, true);
