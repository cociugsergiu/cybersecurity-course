import { aiReady, slots, state } from "../app/state.js";
import { desc } from "../components/html.js";
import { icon } from "../components/icons.js";
import { pageHead } from "../components/page-head.js";

export function viewGuide(): string {
  const step = (n: number, ic: string, title: string, items: string[]) =>
    `<li class="step"><div class="shead"><span class="num">${n}</span>${icon(ic)}<h2>${title}</h2></div><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></li>`;
  const row = (ic: string, what: string, check: string, miss: string) =>
    `<tr><td>${icon(ic)}</td><td><b>${what}</b></td><td>${check}</td><td>${miss}</td></tr>`;
  const chip = (ic: string, text: string) => `<li>${icon(ic)}<span>${text}</span></li>`;
  const kind = (ic: string, name: string, what: string, closes: string) =>
    `<div class="kindcard">${icon(ic)}<h3>${name}</h3><p>${what}</p><p class="closes">${closes}</p></div>`;
  const assessor = aiReady()
    ? `${icon("check")}<span>Claude Code was found on this computer, so written answers are assessed right here.</span>`
    : `${icon("hand")}<span>The <code>claude</code> command was not found on this computer, so written answers are saved for your mentor to check in chat. The Claude desktop app alone does not provide it: install Claude Code for the terminal and sign in once.</span>`;

  return `${pageHead([["guide"]], "How it works", desc(`${slots.length} sessions of about ${state.course.sessionHours} hours, with an AI mentor. Every session follows the same three steps.`))}

  <ol class="flow">
    ${step(1, "terminal", "Start", [
      "Run <code>npm start</code> and open <a href=\"#today\">Today</a>.",
      "In Claude Code, say <b>start the next session</b>.",
      "Your mentor writes the lesson and sets the tasks. Lessons are written one session ahead.",
    ])}
    ${step(2, "book", "Study", [
      "Clear any review cards on Today first.",
      "Read the lesson and answer its exercises where they appear.",
      "Ask your mentor anything, at any point.",
      "Code and write-ups go in <code>my/work/</code>. Labs run in your own lab or on a practice platform; paste output to your mentor.",
    ])}
    ${step(3, "check", "Finish", [
      "Tell your mentor you are done, and roughly how long it took.",
      "An Understand session logs itself when every exercise is finished. Today then asks how long it took.",
      "Build, Break and checkpoint sessions are closed by your mentor, after reviewing your work.",
    ])}
  </ol>

  <div class="card"><h2>Answering exercises</h2>
    <div class="scroll"><table class="answers"><thead><tr><th></th><th>Kind</th><th>Checked</th><th>If you miss</th></tr></thead><tbody>
      ${row("pencil", "Written answer", aiReady() ? "Assessed in a few seconds" : "Saved, then assessed by your mentor in chat", "New explanation and a follow-up question. After 3 misses the solution is shown.")}
      ${row("bolt", "One right answer", "At once", "After 2 misses the solution is shown.")}
      ${row("terminal", "Pasted output, lab flags", "At once", "Never shown. You keep trying.")}
    </tbody></table></div>
    <p class="status">${assessor}</p>
    <ul class="chips">
      ${chip("gauge", "You say how sure you are before sending. Certain and wrong is reviewed first; a lucky guess gets reviewed too.")}
      ${chip("lock", "A prediction is locked before you see the real result.")}
      ${chip("bulb", "Hints come one at a time, and are counted.")}
      ${chip("note", "Every section has a private notes box.")}
    </ul></div>

  <div class="card"><h2>What you miss comes back</h2>
    <ol class="timeline" aria-label="Review schedule: after 3, 7, 21 and 60 days, then closed">
      <li class="miss"><b>Miss</b><span>gap opened</span></li><li><b>3</b><span>days</span></li><li><b>7</b><span>days</span></li><li><b>21</b><span>days</span></li><li><b>60</b><span>days</span></li><li class="closed"><b>${icon("check")}</b><span>closed</span></li>
    </ol>
    <p>An exercise you miss twice, or miss while certain, becomes a <a href="#gaps">knowledge gap</a> and returns as a review card on Today. So does a right answer you said was a guess. Pasted output and lab flags never do. Four correct reviews in a row close a gap. A wrong one brings it back the next day.</p></div>

  <div class="card"><h2>Three kinds of session</h2>
    <div class="kinds">
      ${kind("book", "Understand", "Lesson, exercises, one primary source, then explain it back.", "Completes itself")}
      ${kind("wrench", "Build", "Build to a specification yourself. Hints come in small steps.", "Mentor reviews and closes")}
      ${kind("target", "Break and review", "Attack a lab target, write up the flaw and the fix, take a closing quiz.", "Mentor reviews and closes")}
    </div>
    <p class="status">${icon("flag")}<span><b>Checkpoint.</b> The last session of each phase: a practical challenge, a quiz and a mock interview, done without AI help.</span></p></div>

  <div class="card"><h2>Time</h2>
    <p class="status">${icon("clock")}<span>Progress counts sessions, not dates. Log the hours a session really took. Stop wherever you need to; the session stays open. The <a href="#roadmap">Roadmap</a> forecasts your finish from your real pace.</span></p></div>

  <div class="card"><h2>Shared and private</h2>
    <div class="split">
      <div class="half">${icon("share")}<h3><code>course/</code> <code>app/</code></h3><p>The plan, the lessons and this tracker. Shared through Git.</p></div>
      <div class="half private">${icon("lock")}<h3><code>my/</code></h3><p>Your progress, answers, notes and code. Excluded from Git, so sharing the course never shares your work.</p></div>
    </div>
    <p class="status">${icon("book")}<span>Read lessons here, not in the folder. The files in <code>course/lessons/</code> contain the answers.</span></p></div>

  <div class="card"><h2>Extras</h2>
    <ul class="chips">
      ${chip("shield", "<b>Rank.</b> Rises each time you finish a whole phase.")}
      ${chip("bolt", "<b>Streak.</b> Calendar weeks in a row with at least one logged session. A bonus, not a duty.")}
      ${chip("target", "<b>Radar.</b> One dot per open gap. Dots near the centre are due.")}
      ${chip("flag", "<b>Flags.</b> Now and then one appears in the page background. Click it before it fades. Every 20 flags unlock a short <a href=\"#bonus\">bonus lab</a> on your past lessons and open gaps, with a fun fact from security history as the prize.")}
    </ul></div>

  <div class="card"><h2>Rules</h2>
    <ul class="chips wide">
      ${chip("hand", "Try first, ask second. The struggle is where the skill forms.")}
      ${chip("shield", "Attack only your own lab, practice platforms, or targets that gave written permission.")}
      ${chip("solo", "No mentor? Read the lessons, do the exercises, and log sessions with the form at the bottom of Today.")}
    </ul></div>`;
}
