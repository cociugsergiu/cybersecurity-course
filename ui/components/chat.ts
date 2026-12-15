// The mentor chat: a button in the corner of every page opens a side panel. Keyboard: Enter sends, Shift+Enter is a new
// line, Escape closes and puts focus back on the button. The panel is built once; its history comes from the server.
import { call, get } from "../app/api.js";
import { lesson } from "../app/open-lesson.js";
import { aiReady, state } from "../app/state.js";
import { esc } from "./html.js";
import { markdown } from "./markdown.js";
import { micButton } from "./speech.js";

let panel: HTMLElement, toggle: HTMLButtonElement, log: HTMLElement, form: HTMLFormElement, say: HTMLElement;
/** What a screen reader hears: one line per event. The log itself is not live, so a repaint is never read out whole. */
const speak = (text: string) => { say.textContent = ""; setTimeout(() => (say.textContent = text), 50); };

const bubble = (m: any) => `<div class="msg ${m.role === "user" ? "me" : "mentor"}">
  <p class="who">${m.role === "user" ? "You" : "Mentor"}</p><div class="body">${m.role === "user" ? `<p>${esc(m.text)}</p>` : markdown(m.text)}</div>
  ${m.gap ? `<p class="gapsug">${m.gapAdded ? `<span class="muted">Added to your gaps: ${esc(m.gap)}</span>` : `<button type="button" class="quiet" data-chat-gap="${esc(m.id)}">Add “${esc(m.gap)}” to my gaps</button>`}</p>` : ""}</div>`;

function paint(messages: any[]) {
  log.innerHTML = messages.length ? messages.map(bubble).join("") : `<p class="muted empty">Ask anything about the course or the lesson you are on. The mentor sees where you are and what you find hard, but will not hand you the answer to an exercise you have not finished.</p>`;
  log.scrollTop = log.scrollHeight;
}

async function open() {
  panel.hidden = false;
  toggle.setAttribute("aria-expanded", "true");
  document.documentElement.classList.add("chatopen");
  form.querySelector<HTMLElement>(".error")!.textContent = aiReady() ? "" : "No AI is connected. Set one up in Settings first.";
  form.querySelector("textarea")!.focus();
  const d = await get("chat");
  if (d) paint(d.messages);
}
function close() {
  panel.hidden = true;
  toggle.setAttribute("aria-expanded", "false");
  document.documentElement.classList.remove("chatopen");
  toggle.focus();
}

async function send() {
  const area = form.querySelector("textarea")!, button = form.querySelector<HTMLButtonElement>("button[type=submit]")!, err = form.querySelector<HTMLElement>(".error")!;
  const text = area.value.trim();
  if (!text || button.disabled) return;
  button.disabled = true; err.textContent = "";
  log.insertAdjacentHTML("beforeend", bubble({ role: "user", text }) + `<div class="msg mentor thinking" aria-hidden="true"><p class="who">Mentor</p><div class="body"><span class="dots"><i></i><i></i><i></i></span></div></div>`);
  log.scrollTop = log.scrollHeight;
  speak("The mentor is writing…");
  const session = lesson && lesson.session !== "warmup" ? lesson.session : null;
  const { data, error } = await call("chatSend", { text, session });
  button.disabled = false;
  if (error) { log.querySelector(".thinking")?.remove(); log.lastElementChild?.remove(); say.textContent = ""; err.textContent = error; return; }
  area.value = "";
  paint(data.messages);
  speak("Mentor: " + (log.querySelector(".msg.mentor:last-child .body")?.textContent ?? "").trim());
}

export function mountChat() {
  if (document.querySelector(".chat")) return;
  document.body.insertAdjacentHTML("beforeend", `<button type="button" class="chattoggle" aria-expanded="false" aria-controls="chat" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg><span>Ask the mentor</span></button>
    <aside class="chat" id="chat" role="dialog" aria-label="Mentor chat" hidden>
      <header><h2>Mentor</h2><button type="button" class="quiet" data-chat-clear>Clear</button><button type="button" class="quiet close" data-chat-close aria-label="Close the chat">×</button></header>
      <div class="chatlog" role="log" aria-live="off" aria-label="Conversation" tabindex="0"></div>
      <p class="sr" role="status" data-chat-say></p>
      <form class="stack"><textarea rows="3" maxlength="4000" placeholder="Ask a question. Enter sends, Shift+Enter adds a line." aria-label="Your message"></textarea>
        <div class="row"><button type="submit">Send</button>${micButton()}<span class="error" role="alert"></span></div></form>
    </aside>`);
  panel = document.querySelector<HTMLElement>(".chat")!;
  toggle = document.querySelector<HTMLButtonElement>(".chattoggle")!;
  log = panel.querySelector<HTMLElement>(".chatlog")!;
  form = panel.querySelector("form")!;
  say = panel.querySelector<HTMLElement>("[data-chat-say]")!;
  toggle.addEventListener("click", () => (panel.hidden ? open() : close()));
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); send(); });
  form.querySelector("textarea")!.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  panel.addEventListener("click", async (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-chat-close]")) close();
    else if (t.closest("[data-chat-clear]")) { if (confirm("Clear this conversation? It cannot be brought back.")) { const { data } = await call("chatClear", {}); if (data) { paint(data.messages); form.querySelector("textarea")!.focus(); speak("The conversation is cleared."); } } }
    else if (t.closest("[data-chat-gap]")) { const { data, error } = await call("chatGap", { message: (t.closest("[data-chat-gap]") as HTMLElement).dataset.chatGap }); if (data) { paint(data.messages); form.querySelector("textarea")!.focus(); speak("Added to your knowledge gaps."); } else if (error) form.querySelector<HTMLElement>(".error")!.textContent = error; }
  });
}

/** Shown only where there is a course to talk about and the feature is on. Called after every load. */
export function showChat() {
  const on = Boolean(state.course) && state.app?.features?.chat !== false;
  if (toggle) toggle.hidden = !on;
  if (!on && panel && !panel.hidden) close();
}
