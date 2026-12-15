// The card on Today that has the next session written when there is none yet.
import { call, get } from "../app/api.js";
import { aiHelp, capital, chatMentor } from "../app/labels.js";
import { refresh } from "../app/refresh.js";
import { aiReady } from "../app/state.js";
import { view } from "../app/view.js";
import { esc } from "./html.js";
import { poll, stepList } from "./steps.js";

export const writerSlot = () => `<div data-writer class="stack"></div>`;

const idle = (error: string | null) => `<p class="muted">This session has not been written yet.${chatMentor() ? " Ask your mentor in Claude Code to start it, or have it written here." : " It is written for you now, so it can build on what you found hard so far."}</p>
  ${error ? `<p class="error">It did not work: ${esc(error)}. Finished steps are kept.</p>` : ""}
  ${aiReady() ? `<div class="row"><button type="button" data-write-session>${error ? "Try again" : "Write this session"}</button><span class="error" role="alert"></span></div>` : `<p class="muted">${aiHelp()}</p>`}`;

export async function mountWriter() {
  const box = view.querySelector<HTMLElement>("[data-writer]");
  if (!box) return;
  const job = await get("lessonJob");
  if (job) show(box, job);
}

function show(box: HTMLElement, job: any) {
  box.innerHTML = job.running ? `<p class="muted">Your session is being written. This takes a few minutes; you can leave this page.</p>${stepList(job.running.steps)}
    <div class="row"><button type="button" class="quiet" data-stop-session>Stop</button></div>` : idle(job.error && capital(job.error));
  if (!job.running) return;
  let shown = JSON.stringify(job);
  poll(async () => {
    const next = await get("lessonJob");
    if (!next || !box.isConnected) return box.isConnected;
    if (next.running || next.error) { const now = JSON.stringify(next); if (now !== shown) { shown = now; show(box, next); } return Boolean(next.running); }
    await refresh(); // written, or stopped: the page knows which once it has fresh data
    return false;
  });
}

export async function writerAction(t: HTMLElement) {
  const box = view.querySelector<HTMLElement>("[data-writer]")!;
  (t as HTMLButtonElement).disabled = true;
  const { data, error } = await call("stopSession" in t.dataset ? "lessonStop" : "lessonWrite");
  if (error) { const e = box.querySelector<HTMLElement>(".error[role=alert]"); if (e) e.textContent = error; (t as HTMLButtonElement).disabled = false; }
  else if (data.running) show(box, data);
}
