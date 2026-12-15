import { aiReady, slots, state } from "../app/state.js";
import { aiHelp, capital, chatMentor, finds, kindName, kindWhat, workKinds } from "../app/labels.js";
import { style } from "../app/theme.js";
import { desc, esc } from "../components/html.js";
import { icon } from "../components/icons.js";
import { pageHead } from "../components/page-head.js";
import { perLab } from "../components/rank.js";

export function viewGuide(): string {
  const step = (n: number, ic: string, title: string, items: string[]) =>
    `<li class="step"><div class="shead"><span class="num">${n}</span>${icon(ic)}<h2>${title}</h2></div><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></li>`;
  const row = (ic: string, what: string, check: string, miss: string) =>
    `<tr><td>${icon(ic)}</td><td><b>${what}</b></td><td>${check}</td><td>${miss}</td></tr>`;
  const chip = (ic: string, text: string) => `<li>${icon(ic)}<span>${text}</span></li>`;
  const kind = (ic: string, name: string, what: string, closes: string) =>
    `<div class="kindcard">${icon(ic)}<h3>${name}</h3><p>${what}</p><p class="closes">${closes}</p></div>`;
  const chat = chatMentor(), technical = state.course.technical, work = `${esc(kindName("build"))} and ${esc(kindName("break"))}`;
  const assessor = aiReady()
    ? `${icon("check")}<span>An AI is connected, so written answers are assessed right here.</span>`
    : `${icon("hand")}<span>${aiHelp()} Until then, written answers are saved${chat ? " for your mentor to check in chat" : ""}.</span>`;

  return `${pageHead([["guide"]], "How it works", desc(`${slots.length} sessions of about ${state.course.sessionHours} hours${chat ? ", with an AI mentor" : ""}. Every session follows the same three steps.`))}

  <ol class="flow">
    ${step(1, "book", "Start", chat ? [
      "Run <code>npm start</code> and open <a href=\"#progress\">Progress</a>.",
      "In Claude Code, say <b>start the next session</b>. Your mentor writes the lesson and sets the tasks.",
      "Or press <b>Write this session</b> on Progress to have it written here.",
    ] : [
      "Open <a href=\"#progress\">Progress</a>. It always shows your next session.",
      "Press <b>Write this session</b>. The lesson is written for you, then a second reader checks its facts and answers.",
      "Lessons are written one at a time, so each can build on what you found hard.",
    ])}
    ${step(2, "pencil", "Study", [
      "Clear any review cards on Progress first.",
      "Read the lesson and answer its exercises where they appear.",
      chat ? "Ask your mentor anything, at any point. Code and write-ups go in <code>my/work/</code>." : `In ${work} sessions, do the task yourself first. Take hints one at a time.`,
    ])}
    ${step(3, "check", "Finish", [
      `${/^[aeiou]/i.test(kindName("understand")) ? "An" : "A"} ${esc(kindName("understand"))} session logs itself when every exercise is finished. Progress then asks how long it took.`,
      `${work} sessions end when you hand in your work and it is accepted.`,
      chat ? "Your mentor can review and close them too. Tell them roughly how long it took." : "Work that is not there yet comes back with what to improve. You can hand it in as often as you like.",
    ])}
  </ol>

  <div class="card"><h2>Answering exercises</h2>
    <div class="scroll"><table class="answers"><thead><tr><th></th><th>Kind</th><th>Checked</th><th>If you miss</th></tr></thead><tbody>
      ${row("pencil", "Written answer", aiReady() ? "Assessed in a few seconds" : "Saved until an AI is connected", "New explanation and a follow-up question. After 3 misses the solution is shown.")}
      ${row("bolt", "One right answer", "At once", "After 2 misses the solution is shown.")}
      ${technical ? row("terminal", "Pasted output, lab flags", "At once", "Never shown. You keep trying.") : ""}
      ${row("wrench", `${esc(capital(workKinds()))} work`, "Reviewed when you hand it in", "You hear what is missing, improve it and hand it in again.")}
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
    <p>An exercise you miss twice, or miss while certain, becomes a <a href="#gaps">knowledge gap</a> and returns as a review card on Progress. So does a right answer you said was a guess.${technical ? " Pasted output and lab flags never do." : ""} Four correct reviews in a row close a gap. A wrong one brings it back the next day.</p></div>

  <div class="card"><h2>Three kinds of session</h2>
    <div class="kinds">
      ${kind("book", esc(kindName("understand")), esc(kindWhat("understand")), "Completes itself")}
      ${kind("wrench", esc(kindName("build")), esc(kindWhat("build")), "Ends with a review")}
      ${kind("target", esc(kindName("break")), esc(kindWhat("break")), "Ends with a review")}
    </div>
    <p class="status">${icon("flag")}<span><b>Checkpoint.</b> The last session of each phase: a practical challenge and a check of the whole phase, done without help.</span></p></div>

  <div class="card"><h2>Time</h2>
    <p class="status">${icon("clock")}<span>Progress counts sessions, not dates. Log the hours a session really took. Stop wherever you need to; the session stays open. The <a href="#roadmap">Roadmap</a> forecasts your finish from your real pace.</span></p></div>

  <div class="card"><h2>${chat ? "Shared and private" : "Private"}</h2>
    ${chat ? `<div class="split">
      <div class="half">${icon("share")}<h3><code>course/</code></h3><p>The plan and the lessons. Shared through Git, together with this app.</p></div>
      <div class="half private">${icon("lock")}<h3><code>my/</code></h3><p>Your progress, answers, notes and work. Excluded from Git, so sharing the course never shares your work.</p></div>
    </div>
    <p class="status">${icon("book")}<span>Read lessons here, not in the folder. The files in <code>course/lessons/</code> contain the answers.</span></p>`
    : `<p class="status">${icon("lock")}<span>Your progress, answers and notes are files on this computer. What you write is sent to the AI you connected only when something needs to be written or assessed.</span></p>`}</div>

  <div class="card"><h2>Extras</h2>
    <ul class="chips">
      ${chip("shield", "<b>Rank.</b> Rises each time you finish a whole phase.")}
      ${chip("bolt", "<b>Streak.</b> Calendar weeks in a row with at least one logged session. A bonus, not a duty.")}
      ${chip("target", "<b>Radar.</b> One dot per open gap. Dots near the centre are due.")}
      ${chip(style.icon, `<b>${esc(capital(finds()))}.</b> Now and then one appears in the page background. Click it before it fades. Every ${perLab()} unlock a short <a href="#bonus">bonus lab</a> on your past lessons and open gaps, with a true story from the history of ${esc(state.course.subject)} as the prize.`)}
    </ul></div>

  <div class="card"><h2>Rules</h2>
    <ul class="chips wide">
      ${chip("hand", "Try first, ask second. The struggle is where the skill forms.")}
      ${(state.course.rules as string[]).map((r) => chip("shield", esc(r))).join("")}
      ${chip("solo", "Studied away from this app? Log the session with the form at the bottom of Progress.")}
    </ul></div>`;
}
