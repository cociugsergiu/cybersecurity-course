import { kindShort } from "../app/labels.js";
import { portfolioLink } from "../components/portfolio-link.js";
import { doneCount, forecast, phaseDone, phaseStatus, realPace, slots, state } from "../app/state.js";
import { view } from "../app/view.js";
import { desc, esc, list, pill, statusText } from "../components/html.js";
import { pageHead } from "../components/page-head.js";
import { fxPageRain } from "../effects/stage.js";

export function viewRoadmap(): string {
  const total = slots.length, done = doneCount(), c = state.course;
  const paceOptions = [1, 2, 3, 4, 5, 6, 8].map((v) =>
    `<option value="${v}" ${v === state.progress.plannedPace ? "selected" : ""}>${v} a week (${v * c.sessionHours} h)</option>`).join("");
  let cum = 0;
  const segs = c.phases.map((p: any) => {
    const part = (phaseDone(p) / p.sessions) * 100;
    return `<a class="seg" href="#roadmap" data-jump="phase-${p.n}" data-cat="${p.cat}" data-flex="${p.sessions}" title="Phase ${p.n}: ${esc(p.name)}"><i data-w="${part}"></i><b>${p.n}</b></a>`;
  }).join("");
  const ticks = `<span data-left="0">0</span>` + c.phases.map((p: any) => {
    cum += p.sessions;
    return p.sessions >= 10 || cum === total ? `<span data-left="${(cum / total) * 100}">${cum}</span>` : "";
  }).join("");
  const pins = `<div class="pin here" data-left="${Math.max(2.5, ((done + 0.5) / total) * 100)}"><span>you</span></div>` +
    c.milestones.map((m: any) => `<div class="pin" data-left="${(m.afterSession / total) * 100}"><span>${esc(m.id)}</span></div>`).join("");
  let from = 0;
  const phases = c.phases.map((p: any) => {
    const st = phaseStatus(p), a = from + 1, b = from + p.sessions;
    from = b;
    const passed = state.progress.checkpointsPassed.includes(p.n);
    return `<article class="card phase ${st === "current" ? "current" : ""}" id="phase-${p.n}" data-cat="${p.cat}" data-pulse>
      <div class="phead"><span class="pnum">PHASE ${p.n}</span><h3>${esc(p.name)}</h3>${pill(st, statusText[st] + (passed ? ", checkpoint passed" : ""), `phase-${p.n}`)}
        <span class="right">sessions ${a} to ${b} · <span data-ticker="phase-done-${p.n}">${phaseDone(p)} of ${p.sessions} done</span> · ${p.sessions * c.sessionHours} h</span></div>
      <p class="muted">${esc(p.why)}</p>
      <div class="cols">
        <div><p class="label">${esc(kindShort("understand"))}</p>${list(p.understand)}</div>
        <div><p class="label">${esc(kindShort("build"))}</p>${list(p.build)}</div>
        <div><p class="label">${esc(kindShort("break"))}</p>${list(p.break)}</div>
        <div><p class="label">Checkpoint</p><p>${esc(p.checkpoint)}</p>${state.app?.features?.boss === false ? "" : `<p><a class="bosslink" href="#boss/${esc(p.id)}">${state.progress.bosses?.[p.id] ? "Boss beaten · fight again" : "Face the boss"}</a></p>`}</div>
      </div>${p.note ? `<p class="note">${esc(p.note)}</p>` : ""}
    </article>`;
  }).join("");
  const rp = realPace();
  return `${pageHead([["roadmap"]], "Roadmap", desc(`All ${c.phases.length} phases on one track, with the milestones and your forecast finish. The background gets busier with every phase you scroll past.`), portfolioLink())}
  <div class="card">
    <div class="row"><label for="pace">Planned pace</label><select id="pace" class="auto">${paceOptions}</select>
      <span class="muted" data-ticker="pace-note">${rp ? `Your real pace is ${rp.toFixed(1)} a week, and the forecast uses it.` : "The forecast switches to your real pace after about three weeks of logged sessions."}</span></div>
    <p>Forecast finish: <b data-ticker="forecast-full">${esc(forecast(total))}</b></p>
    <div class="scroll"><div class="track"><div class="pins">${pins}</div><div class="bar">${segs}</div><div class="ticks">${ticks}</div></div></div>
    <ul class="key">${Object.values(c.categories).map((v, i) => `<li data-cat="${i + 1}"><span class="sw"></span>${esc(v)}</li>`).join("")}</ul>
    <ul class="key">${c.milestones.map((m: any) => `<li><span class="pill">${esc(m.id)}</span>Session ${m.afterSession}: ${esc(m.text)}. <span data-ticker="milestone-${esc(m.id)}">${esc(forecast(m.afterSession))}</span></li>`).join("")}</ul>
  </div>
  <div class="stack">${phases}</div>`;
}

// On the Roadmap the background gets a little busier for every phase scrolled past:
// a phase counts once its top has crossed the middle of the window.
export function roadmapRain() {
  const phases = [...view.querySelectorAll<HTMLElement>("article.phase")];
  if (!phases.length) return;
  // The last phase may never reach the middle of the window, so the end of the page counts as all of them passed.
  const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const passed = atEnd ? phases.length : phases.filter((p) => p.getBoundingClientRect().top < innerHeight / 2).length;
  fxPageRain(passed / phases.length);
}
