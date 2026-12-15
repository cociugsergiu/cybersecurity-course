// A boss fight over one phase. The server holds the map; this page shows the step the learner is on, the lives left,
// the boss's health and what happened so far. Each answer comes back as the next state of the fight.
import { call, get } from "../app/api.js";
import { openLesson } from "../app/open-lesson.js";
import type { Screen } from "../app/screen.js";
import { aiReady } from "../app/state.js";
import { view } from "../app/view.js";
import { applyGeometry, desc, esc, pill } from "../components/html.js";
import { exerciseSlot, inline } from "../components/markdown.js";
import { busyLine, waitClock } from "./bonus.js";
import { cancellable } from "../app/wait.js";
import { hexAnswer } from "../components/hex-scene.js";
import { scramble, typeOut } from "../components/motion.js";
import { pageHead } from "../components/page-head.js";
import { fxRipple } from "../effects/stage.js";

const hearts = (left: number, all: number) => `<span class="lives" role="img" aria-label="${left} of ${all} lives left">${Array.from({ length: all }, (_, i) => `<i class="${i < left ? "on" : ""}"></i>`).join("")}</span>`;
const health = (d: any) => `<div class="bosshp"><span class="label">${esc(d.boss)}</span><span class="meter" role="meter" aria-label="Boss health" aria-valuemin="0" aria-valuemax="${d.fullHealth}" aria-valuenow="${d.health}"><span data-w="${d.fullHealth ? (d.health / d.fullHealth) * 100 : 0}"></span></span><span class="muted">${d.health} hit${d.health === 1 ? "" : "s"} to go</span></div>`;
const log = (d: any) => d.log?.length ? `<ol class="bosslog">${d.log.map((l: any) => `<li class="${l.hit ? "hit" : "miss"}"><p class="muted">${esc(l.story)}</p><p>${pill(l.hit ? "done" : "warn", l.hit ? "Hit" : "Miss")} <b>${esc(l.question)}</b>: ${esc(l.text)}</p>${!l.hit && l.explanation ? `<p class="muted">${inline(l.explanation)}</p>` : ""}</li>`).join("")}</ol>` : "";

function body(d: any): string {
  if (!d.unlocked && d.state === "none") return `<div class="card"><h2>Locked</h2><p class="muted">The boss of this phase shows up once ${d.phase.needed} of its ${d.phase.sessions} sessions are done. You have done ${d.phase.done}.</p></div>`;
  if (d.state === "none") return `<div class="card bosscard"><h2>Face the boss</h2>
    <p>A short scenario over everything this phase taught, leaning on what you found hard. Every step is one question with an instant check. A hit moves the story on; a miss costs one of your ${d.lives} lives and may send you on a detour.</p>
    <p class="muted">Building it takes one AI request, usually under a minute. Playing it, and playing it again, costs nothing.</p>
    <div class="row"><button type="button" data-boss-build ${aiReady() ? "" : "disabled"}>Build the boss</button>${busyLine("span", "gen muted")}<span class="error" role="alert">${aiReady() ? "" : "No AI is connected. Set one up in Settings first."}</span></div></div>`;
  const again = `<div class="row"><button type="button" data-boss-start>${d.state === "ready" ? "Start the fight" : "Fight again"}</button>${d.state !== "ready" && d.unlocked ? `<button type="button" class="quiet" data-boss-build>Build a new boss</button>` : ""}${busyLine("span", "gen muted")}<span class="error" role="alert"></span></div>`;
  if (d.state === "ready") return `<div class="card bosscard"><h2>${esc(d.boss)}</h2><p>${inline(d.intro)}</p><p class="muted">${d.lives} lives. Answers are checked at once.</p>${again}</div>`;
  const status = `<div class="card bossbar">${hearts(d.livesLeft, d.lives)}${health(d)}</div>`;
  if (d.state === "playing") return `${status}${log(d)}<div class="card bossstep" tabindex="-1"><p class="story" data-story>${inline(d.step.story)}</p></div>${exerciseSlot(d.step.exercise.id)}`;
  return `${status}<div class="card bossend ${d.state}"><h2 tabindex="-1">${d.state === "won" ? "Victory" : d.livesLeft > 0 ? "It got away" : "Defeated"}</h2><p data-story>${inline(d.ending)}</p>${again}</div>${log(d)}`;
}

let current: any = null;

function paint(d: any, fresh = false) {
  current = d;
  const box = view.querySelector<HTMLElement>("[data-boss]");
  if (!box) return;
  box.innerHTML = body(d);
  applyGeometry(box);
  if (d.state === "playing") openLesson({ session: "boss:" + d.phase.id, exercises: [d.step.exercise] });
  const story = box.querySelector<HTMLElement>("[data-story]");
  if (story && !fresh) typeOut(story);
  const end = box.querySelector<HTMLElement>(".bossend h2");
  if (end) { scramble(end); const at = end.getBoundingClientRect(); fxRipple(at.left + at.width / 2, at.top, d.state === "won" ? 150 : 35); }
  (box.querySelector<HTMLElement>(".bossstep, .bossend") ?? box).scrollIntoView({ block: "nearest" });
  // After an answer or a build, focus moves to what came of it: the next step, the ending, or the button to start.
  if (!fresh) box.querySelector<HTMLElement>(".bossstep, .bossend h2, [data-boss-start]")?.focus({ preventScroll: true });
}

/** One line for screen readers on what the last answer did. */
function outcome(d: any): string {
  const last = d.log?.at(-1);
  const lives = `${d.livesLeft} ${d.livesLeft === 1 ? "life" : "lives"} left`;
  if (d.state === "won") return `Hit. Victory, with ${lives}.`;
  if (d.state === "lost") return d.livesLeft > 0 ? `Miss. The boss got away.` : "Miss. No lives left: defeated.";
  if (!last) return "";
  return last.hit ? `Hit. ${d.health} ${d.health === 1 ? "hit" : "hits"} to go.` : `Miss. ${lives}.`;
}

export async function viewBoss(phase: string): Promise<Screen> {
  const d = await get("boss?phase=" + encodeURIComponent(phase));
  if (!d) return pageHead([["roadmap", "#roadmap"], ["boss"]], "Boss fight", `<p class="muted">There is no such phase. <a href="#roadmap">Roadmap</a></p>`);
  const sub = desc(`Phase ${d.phase.n}: ${d.phase.name}${d.won ? ` · beaten on ${d.won.won} with ${d.won.livesLeft} ${d.won.livesLeft === 1 ? "life" : "lives"} left` : ""}${d.required ? " · needed to pass the checkpoint" : ""}`);
  return { html: `${pageHead([["roadmap", "#roadmap"], [`phase-${d.phase.n}`], ["boss"]], "Boss fight", sub)}<div class="stack boss" data-boss></div><p class="sr" role="status" data-boss-say></p>`, mounted: () => paint(d, true) };
}

/** Called by the answer form while a fight is on screen. */
export async function bossAnswer(answer: unknown, signal?: AbortSignal): Promise<string | null> {
  if (!current?.step) return "There is no fight going on";
  const { data, error } = await call("bossAnswer", { phase: current.phase.id, step: current.step.id, answer }, signal);
  if (error) return error;
  paint(data);
  const last = data.log?.at(-1);
  if (last) hexAnswer(last.hit);
  const say = view.querySelector<HTMLElement>("[data-boss-say]");
  if (say) { say.textContent = ""; setTimeout(() => (say.textContent = outcome(data)), 50); }
  return null;
}

document.addEventListener("click", async (e) => {
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-boss-build], [data-boss-start]");
  if (!t || !current) return;
  const row = t.closest(".row")!, err = row.querySelector<HTMLElement>(".error")!, gen = row.querySelector<HTMLElement>(".gen")!;
  t.disabled = true; err.textContent = "";
  if (t.hasAttribute("data-boss-build")) {
    if (current.state !== "none" && !confirm("Replace this boss with a new one? That takes another AI request.")) { t.disabled = false; return; }
    const stop = waitClock(gen, "Building the boss… this usually takes a minute or two.");
    const wait = cancellable(t);
    const { data, error } = await call("bossBuild", { phase: current.phase.id }, wait.signal);
    stop();
    t.disabled = false;
    wait.done();
    if (error) { err.textContent = error; return; }
    paint(data);
  } else {
    const { data, error } = await call("bossStart", { phase: current.phase.id });
    if (error) { err.textContent = error; t.disabled = false; return; }
    paint(data);
  }
});
