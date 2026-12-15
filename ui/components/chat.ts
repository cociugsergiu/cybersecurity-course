// The mentor chat: a button in the corner of every page opens a side panel. Keyboard: Enter sends, Shift+Enter is a new
// line, Escape closes and puts focus back on the button. The panel is built once; its history comes from the server.
import { call, get } from "../app/api.js";
import { lesson } from "../app/open-lesson.js";
import { aiReady, load as reload, slots, slotTitle, state } from "../app/state.js";
import { esc } from "./html.js";
import { hexFace, hexPreload, hexState } from "./hex.js";
import { markdown } from "./markdown.js";
import { micButton } from "./speech.js";

let panel: HTMLElement, toggle: HTMLButtonElement, log: HTMLElement, form: HTMLFormElement, say: HTMLElement;
/** What a screen reader hears: one line per event. The log itself is not live, so a repaint is never read out whole. */
const speak = (text: string) => { say.textContent = ""; setTimeout(() => (say.textContent = text), 50); };

let shown: any[] = [];
const titleOf = (session: string) => { const s = slots.find((x) => x.id === session); return s ? slotTitle(s) : "a bonus lab"; };
const written = (session: string) => Boolean(slots.find((x) => x.id === session)?.plan?.lesson);

/** The next step a reply suggested, as the page stands now: a button while it can still be done, a note once it is. */
function actionRow(m: any): string {
  const a = m.action;
  if (!a) return "";
  const t = esc(a.title), id = esc(m.id);
  let inner = "";
  if (a.kind === "log_lesson") {
    inner = state.progress.sessions[a.session] ? `<span class="muted">Logged as done: ${t}</span>`
      : `<button type="button" class="quiet" data-chat-act="${id}">Log “${t}” as done</button>`;
  } else if (a.kind === "open_next") {
    inner = `<button type="button" class="quiet" data-chat-act="${id}">${written(a.session) ? `Open “${t}”` : `Go to “${t}” on Progress`}</button>`;
  } else if (a.kind === "write_next") {
    inner = written(a.session) ? `<button type="button" class="quiet" data-chat-act="${id}" data-open>Open “${t}”, it is written</button>`
      : `<button type="button" class="quiet" data-chat-act="${id}">Write the lesson “${t}”</button>`;
  }
  return `<div class="chatact" data-act-box="${id}">${inner}</div>`;
}

const bubble = (m: any) => `<div class="msg ${m.role === "user" ? "me" : "mentor"}">
  <p class="who">${m.role === "user" ? "You" : `${hexFace("s")}<span>Hex</span>`}</p><div class="body">${m.role === "user" ? `<p>${esc(m.text)}</p>` : markdown(m.text)}</div>
  ${m.gap ? `<p class="gapsug">${m.gapAdded ? `<span class="muted">Added to your gaps: ${esc(m.gap)}</span>` : `<button type="button" class="quiet" data-chat-gap="${esc(m.id)}">Add “${esc(m.gap)}” to my gaps</button>`}</p>` : ""}${actionRow(m)}</div>`;

/** A line where the conversation moves into another lesson, or out of one. Only that lesson's talk goes to the mentor. */
function withDividers(messages: any[]): string {
  let at: string | null | undefined;
  return messages.map((m) => {
    const here = m.session ?? null;
    const line = at !== undefined && here !== at ? `<p class="chatdiv"><span>${here ? `In the lesson ${esc(titleOf(here))}` : "Outside a lesson"}</span></p>` : "";
    at = here;
    return line + bubble(m);
  }).join("");
}

/** Runs a suggested step after the click. Logging asks for the time spent first, right in the chat. */
async function act(button: HTMLElement) {
  const box = button.closest<HTMLElement>("[data-act-box]")!, m = shown.find((x) => x.id === button.dataset.chatAct), a = m?.action;
  const err = form.querySelector<HTMLElement>(".error")!;
  if (!a) return;
  if (a.kind === "open_next" || "open" in button.dataset) { location.hash = written(a.session) ? "#lesson/" + a.session : "#progress"; return; }
  if (a.kind === "write_next") {
    button.setAttribute("disabled", "");
    const { error } = await call("lessonWrite", {});
    if (error) { button.removeAttribute("disabled"); err.textContent = error; return; }
    box.innerHTML = `<span class="muted">Writing “${esc(a.title)}” now. It takes a few minutes; <a href="#progress">Progress</a> shows how it is going.</span>`;
    speak("The next lesson is being written.");
    return;
  }
  if (a.kind === "log_lesson") {
    box.innerHTML = `<form class="row chatlog-hours" data-chat-log="${esc(m.id)}"><label class="field">Time spent, in hours<input type="number" name="hours" class="short" min="0.25" max="24" step="0.25" value="1" required></label>
      <button type="submit">Log session</button><button type="button" class="quiet" data-chat-cancel="${esc(m.id)}">Cancel</button></form>`;
    box.querySelector<HTMLInputElement>("input")!.focus();
  }
}

async function logLesson(f: HTMLFormElement) {
  const m = shown.find((x) => x.id === f.dataset.chatLog), err = form.querySelector<HTMLElement>(".error")!;
  const button = f.querySelector<HTMLButtonElement>("button[type=submit]")!;
  if (!m || button.disabled) return;
  button.disabled = true;
  const { error } = await call("session", { session: m.action.session, hours: Number(new FormData(f).get("hours")) });
  if (error) { button.disabled = false; err.textContent = error; return; }
  await reload(); // the page's copy of the course, so the next session and its lesson are known
  window.dispatchEvent(new HashChangeEvent("hashchange")); // redraws the page under the chat
  const next = slots.find((s) => !state.progress.sessions[s.id]);
  const box = f.closest<HTMLElement>("[data-act-box]")!;
  box.innerHTML = `<span class="muted">Logged as done: ${esc(m.action.title)}.</span>${next ? (written(next.id)
    ? ` <a href="#lesson/${esc(next.id)}">Open the next lesson, “${esc(slotTitle(next))}”</a>`
    : ` <a href="#progress">Write the next lesson on Progress</a>`) : ""}`;
  speak("Logged as done.");
  // The form is gone: focus goes to the next step, or to the note that says it is done.
  const link = box.querySelector<HTMLElement>("a");
  if (link) link.focus(); else { box.tabIndex = -1; box.focus(); }
}

function paint(messages: any[]) {
  shown = messages;
  log.innerHTML = messages.length ? withDividers(messages) : `<div class="hello">${hexFace("xl")}<p class="muted">I'm Hex, your mentor. Ask me anything about the course or the lesson you are on: a term, a concept, how something works. I see where you are and what you find hard, but will not hand you the answer to an exercise you have not finished.</p></div>`;
  log.scrollTop = log.scrollHeight;
}

async function open() {
  panel.hidden = false;
  toggle.setAttribute("aria-expanded", "true");
  document.documentElement.classList.add("chatopen");
  form.querySelector<HTMLElement>(".error")!.textContent = aiReady() ? "" : "No AI is connected. Set one up in Settings first.";
  form.querySelector("textarea")!.focus();
  holdFocus();
  const d = await get("chat");
  if (d) paint(d.messages);
  else form.querySelector<HTMLElement>(".error")!.textContent = "The conversation could not be loaded. Is the tracker server still running?";
}

/** On a phone the panel covers the page: there it is a modal dialog, and nothing behind it can be reached until it
 *  closes. On a wide screen it sits beside the page, which stays usable: there it is a side panel (complementary). */
const covers = matchMedia("(max-width: 600px)");
function holdFocus() {
  const on = !panel.hidden && covers.matches;
  if (on) { panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); }
  else { panel.removeAttribute("role"); panel.removeAttribute("aria-modal"); } // an <aside>: complementary
  // Everything else on the page, the notices and the menu included, is out of reach while the dialog is open.
  for (const el of document.body.children) if (el !== panel && !(el instanceof HTMLScriptElement)) el.toggleAttribute("inert", on);
  if (on && !panel.contains(document.activeElement)) form.querySelector("textarea")!.focus();
}
covers.addEventListener("change", () => { if (panel) holdFocus(); });

function close() {
  panel.hidden = true;
  toggle.setAttribute("aria-expanded", "false");
  document.documentElement.classList.remove("chatopen");
  holdFocus();
  toggle.focus();
}

async function send() {
  const area = form.querySelector("textarea")!, button = form.querySelector<HTMLButtonElement>("button[type=submit]")!, err = form.querySelector<HTMLElement>(".error")!;
  const text = area.value.trim();
  if (!text || button.disabled) return;
  button.disabled = true; err.textContent = "";
  log.insertAdjacentHTML("beforeend", bubble({ role: "user", text }) + `<div class="msg mentor thinking" aria-hidden="true"><p class="who">${hexFace("s", "thinking")}<span>Hex</span></p><div class="body"><span class="dots"><i></i><i></i><i></i></span></div></div>`);
  log.scrollTop = log.scrollHeight;
  speak("Hex is writing…");
  hexState(panel.querySelector("header")!, "thinking");
  const session = lesson && lesson.session !== "warmup" ? lesson.session : null;
  const { data, error } = await call("chatSend", { text, session });
  button.disabled = false;
  if (error) { hexState(panel.querySelector("header")!, "error"); log.querySelector(".thinking")?.remove(); log.lastElementChild?.remove(); say.textContent = ""; err.textContent = error; return; }
  area.value = "";
  paint(data.messages);
  hexState(panel.querySelector("header")!, "speaking");
  speak("Hex: " + (log.querySelector(".msg.mentor:last-child .body")?.textContent ?? "").trim());
}

export function mountChat() {
  if (document.querySelector(".chat")) return;
  document.body.insertAdjacentHTML("beforeend", `<button type="button" class="chattoggle" aria-expanded="false" aria-controls="chat" hidden>
      ${hexFace("go")}<span class="say">Ask Hex</span></button>
    <aside class="chat" id="chat" aria-label="Chat with Hex, your mentor" hidden>
      <header>${hexFace("l")}<h2>Hex<small>your mentor</small></h2><button type="button" class="quiet" data-chat-clear>Clear chat</button><button type="button" class="quiet close" data-chat-close aria-label="Close the chat">×</button></header>
      <div class="chatlog" role="log" aria-live="off" aria-label="Conversation" tabindex="0"></div>
      <p class="sr" role="status" data-chat-say></p>
      <form class="stack"><textarea rows="3" maxlength="4000" placeholder="Ask a question. Enter sends, Shift+Enter adds a line." aria-label="Your message"></textarea>
        <div class="row"><button type="submit">Send</button>${micButton()}<span class="error" role="alert"></span></div></form>
    </aside>`);
  panel = document.querySelector<HTMLElement>(".chat")!;
  toggle = document.querySelector<HTMLButtonElement>(".chattoggle")!;
  hexPreload();
  log = panel.querySelector<HTMLElement>(".chatlog")!;
  form = panel.querySelector("form")!;
  say = panel.querySelector<HTMLElement>("[data-chat-say]")!;
  toggle.addEventListener("click", () => (panel.hidden ? open() : close()));
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  // Listening while you dictate: the mic button's pressed state says when it records.
  new MutationObserver(() => {
    const on = panel.querySelector("[data-mic]")?.getAttribute("aria-pressed") === "true";
    const head = panel.querySelector<HTMLElement>("header .hex");
    if (head && (on || head.dataset.state === "listening")) hexState(panel.querySelector("header")!, on ? "listening" : "idle");
  }).observe(form, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
  form.addEventListener("submit", (e) => { e.preventDefault(); send(); });
  panel.addEventListener("submit", (e) => { const f = (e.target as HTMLElement).closest<HTMLFormElement>("[data-chat-log]"); if (f) { e.preventDefault(); logLesson(f); } });
  form.querySelector("textarea")!.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  panel.addEventListener("click", async (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-chat-close]")) close();
    else if (t.closest("[data-chat-clear]")) {
      if (!confirm("Clear this conversation? It cannot be brought back.")) return;
      const { data, error } = await call("chatClear", {});
      if (data) { paint(data.messages); form.querySelector("textarea")!.focus(); speak("The conversation is cleared."); }
      else form.querySelector<HTMLElement>(".error")!.textContent = error || "The conversation could not be cleared.";
    }
    else if (t.closest("[data-chat-act]")) await act(t.closest<HTMLElement>("[data-chat-act]")!);
    else if (t.closest("[data-chat-cancel]")) { // back to the suggestion, with focus on it again
      const id = t.closest<HTMLElement>("[data-chat-cancel]")!.dataset.chatCancel!;
      paint(shown);
      log.querySelector<HTMLElement>(`[data-chat-act="${CSS.escape(id)}"]`)?.focus();
    }
    else if (t.closest("[data-chat-gap]")) { const { data, error } = await call("chatGap", { message: (t.closest("[data-chat-gap]") as HTMLElement).dataset.chatGap }); if (data) { paint(data.messages); form.querySelector("textarea")!.focus(); speak("Added to your knowledge gaps."); } else if (error) form.querySelector<HTMLElement>(".error")!.textContent = error; }
  });
}

/** Shown only where there is a course to talk about and the feature is on. Called after every load. */
export function showChat() {
  const on = Boolean(state.course) && state.app?.features?.chat !== false;
  if (toggle) toggle.hidden = !on;
  if (!on && panel && !panel.hidden) close();
}
