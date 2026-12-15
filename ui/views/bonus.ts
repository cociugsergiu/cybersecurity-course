// Bonus labs: the list, building a new one, and an open lab.
import { call, get } from "../app/api.js";
import { aiHelp, chatMentor, finds } from "../app/labels.js";
import { lesson, openLesson } from "../app/open-lesson.js";
import type { Screen } from "../app/screen.js";
import { aiReady, isDone, openGaps, slots, slotTitle, state } from "../app/state.js";
import { style } from "../app/theme.js";
import { view } from "../app/view.js";
import { cancellable, elapsed } from "../app/wait.js";
import { buildConsole } from "../components/build-console.js";
import { desc, esc, pill } from "../components/html.js";
import { icon } from "../components/icons.js";
import { exerciseSlot, inline, markdown } from "../components/markdown.js";
import { scramble, typeOut } from "../components/motion.js";
import { pageHead } from "../components/page-head.js";
import { labsUnlocked, perLab } from "../components/rank.js";
import { bonusBackground } from "../effects/page-background.js";

export function viewBonus(): string {
  const b = state.bonus, flags = Number(state.progress.flagsFound) || 0, n = b.labs.length + 1;
  const labs = b.labs.map((l: any) => {
    const st = l.done >= l.total ? "done" : l.done ? "current" : "pending";
    return `<div class="card excard">${icon(style.icon)}<span class="stack"><h3><a class="cardlink" href="#bonus/${esc(l.id)}">Lab ${esc(l.n)}: ${esc(l.title)}</a></h3>
      <span class="muted">${esc(l.done)} of ${esc(l.total)} done · about ${esc(l.minutes)} minutes</span></span>${pill(st, st === "done" ? "Complete" : st === "current" ? "In progress" : "New")}</div>`;
  }).join("");
  let next: string;
  if (labsUnlocked() >= n) {
    next = `<div class="card focus bonusmake"><p class="label">Unlocked with ${n * perLab()} ${esc(finds())}</p><h2>Bonus lab ${n} is waiting</h2>
      <p>It is written for you from your finished lessons and open knowledge gaps: a few quick exercises with a twist, and a true story from the history of ${esc(state.course.subject)} as the prize.</p>
      ${b.missing ? `<p class="muted">The tracker server needs a restart before it can build labs: press Ctrl+C where it runs, then <code>npm start</code>.</p>`
        : b.generating ? `<p class="muted">It is being built right now. Come back in a minute.</p>`
        : aiReady() ? `<div class="row"><button type="button" data-bonus-make>Build my lab</button><span class="error" role="alert"></span></div><div class="buildconsole" aria-hidden="true" data-console hidden></div>${busyLine("p", "gen mono")}`
        : `<p class="muted">${aiHelp()}${chatMentor() ? ` Or ask your mentor in chat: “write bonus lab ${n}”.` : ""}</p>`}</div>`;
  } else {
    next = `<div class="card"><h2>Next lab at ${n * perLab()} ${esc(finds())}</h2><p class="muted">You have ${flags}. They appear now and then in the page background; click one before it fades.</p>
      <div class="meter"><span data-w="${((flags % perLab()) / perLab()) * 100}"></span></div></div>`;
  }
  return `${pageHead([["bonus"]], "Bonus labs", desc(`Rewards for the ${finds()} you find. Each is a short mission on what you have already studied, aimed at the topics that were shaky.`))}
    <div class="stack">${next}${labs}</div>`;
}

/** A busy line ("> Building your lab…"). Screen readers hear only the plain status copy, once; the copy on screen,
 *  with its "> " sign and rolling letters, is hidden from them. */
export const busyLine = (tag: string, cls: string) =>
  `<${tag} class="${cls}"><span class="sr" role="status" data-busy-say></span><span aria-hidden="true" data-busy-show></span></${tag}>`;
export function showBusy(el: HTMLElement, text: string) {
  const say = el.querySelector<HTMLElement>("[data-busy-say]"), show = el.querySelector<HTMLElement>("[data-busy-show]");
  if (say) say.textContent = text;
  if (show) { show.textContent = text; if (text) scramble(show); }
}

/** An honest wait: the same words the whole time, and on screen how long it has been. The server sends no steps, so
 *  the page shows none. Screen readers hear the words once; the seconds are on screen only. Returns the stop. */
export function waitClock(el: HTMLElement, text: string): () => void {
  showBusy(el, text);
  const show = el.querySelector<HTMLElement>("[data-busy-show]"), from = Date.now();
  const timer = setInterval(() => { if (show) show.textContent = `${text} ${elapsed(Date.now() - from)}`; }, 1000);
  return () => { clearInterval(timer); showBusy(el, ""); };
}

// What a lab is written from (core/ai/bonus.ts): the open gaps and the finished lessons. A few of each are enough to show.
export const labSources = () => [
  ...openGaps().slice(0, 4).map((g: any) => ({ kind: "gap", name: String(g.topic) })),
  ...slots.filter((s) => isDone(s.id)).slice(-4).map((s) => ({ kind: "lesson", name: slotTitle(s) })),
];

export async function buildBonus(button: HTMLButtonElement) {
  const card = button.closest(".card")!, status = card.querySelector<HTMLElement>(".gen")!, errorBox = card.querySelector<HTMLElement>(".error")!;
  button.disabled = true;
  errorBox.textContent = "";
  const stop = waitClock(status, "Building your lab… this usually takes a minute or two.");
  const stopConsole = buildConsole(card.querySelector<HTMLElement>("[data-console]")!, `bonus lab ${state.bonus.labs.length + 1}`, labSources());
  const wait = cancellable(button);
  const { data, error } = await call("bonusCreate", {}, wait.signal);
  stop();
  stopConsole();
  button.disabled = false;
  wait.done();
  if (error) { errorBox.textContent = error; return; }
  location.hash = "#bonus/" + data.id;
}

function funFact(data: any): string {
  if (data.funFact) return `<div class="funfact open"><p class="label">${icon("bulb")} ${style.opened}</p><h3 data-ff-title>${esc(data.funFact.title)}</h3><p data-ff-text>${inline(data.funFact.text)}</p></div>`;
  const noise = Array.from({ length: 180 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("").replace(/(.{4})/g, "$1 ");
  return `<div class="funfact locked"><p class="label">${icon("lock")} ${style.sealed}</p><p class="cipher mono" aria-hidden="true">${noise}</p><p class="muted">Finish every exercise in this lab to ${style.open} it.</p></div>`;
}

export async function viewBonusLab(id: string): Promise<Screen> {
  const data = await get("bonus?id=" + encodeURIComponent(id));
  if (!data) return pageHead([["bonus", "#bonus"], [id]], "Bonus lab", `<p class="muted">This bonus lab does not exist. <a href="#bonus">All bonus labs</a></p>`);
  const sub = `<p class="row"><span class="muted">Bonus lab ${esc(data.n)} · about ${esc(data.minutes)} minutes</span>${data.complete ? pill("done", "Lab complete") : `<span data-lab-state></span>`}</p>`;
  const html = `${pageHead([["bonus", "#bonus"], [`lab-${data.n}`]], data.title, sub)}<article class="sheet bonuslab">
    <p class="label">Mission briefing</p>
    <div class="prose">${markdown(data.story)}${data.exercises.map((e: any) => exerciseSlot(e.id)).join("")}</div>
    <div data-funfact>${funFact(data)}</div></article>`;
  return { html, mounted: () => { openLesson(data); bonusBackground(id, Boolean(data.complete)); } };
}

// After an answer: when the last exercise of a bonus lab is finished, the fun fact opens in place.
export async function checkBonusFinished() {
  const current = lesson;
  if (!current?.session.startsWith("bonus-") || ![...current.exercises.values()].every((e: any) => e.status === "done" || e.status === "shown")) return;
  const box = view.querySelector<HTMLElement>("[data-funfact]");
  if (!box || box.querySelector(".open")) return;
  const data = await get("bonus?id=" + encodeURIComponent(current.session));
  if (!data || lesson !== current) return;
  box.innerHTML = funFact(data);
  const title = box.querySelector<HTMLElement>("[data-ff-title]"), text = box.querySelector<HTMLElement>("[data-ff-text]");
  if (title) scramble(title, "0123456789abcdef");
  if (text) typeOut(text);
  const state = view.querySelector<HTMLElement>("[data-lab-state]");
  if (state) state.outerHTML = pill("done", "Lab complete");
  bonusBackground(current.session, true, true);
}
