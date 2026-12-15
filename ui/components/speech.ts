// Speaking instead of typing: a microphone button next to written answers, using the browser's own speech recognition.
// That recognition is not done by this app: Chrome and Edge send the audio to Google or Microsoft, Safari to Apple (or
// keep it on the device). So the first use asks, once per browser, after saying where the audio goes.
// The words land in the text field, where they can be corrected before anything is sent.
import { stored, store } from "../app/browser-store.js";
import { state } from "../app/state.js";

const Recognition: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
export const canSpeak = () => Boolean(Recognition);

/** The button. Where the browser cannot turn speech into text, it explains how to dictate instead. */
export const micButton = (label = "Speak") => `<button type="button" class="quiet mic" data-mic aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>${label}</span></button>`;

const where = () => {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return "Edge sends the audio to Microsoft";
  if (/Chrome\//.test(ua)) return "Chrome sends the audio to Google";
  if (/Safari\//.test(ua)) return "Safari sends the audio to Apple, or keeps it on this device when it can";
  return "your browser may send the audio to its maker";
};

let active: { rec: any; button: HTMLButtonElement } | null = null;

function stop() {
  if (!active) return;
  active.rec.stop();
}

function start(button: HTMLButtonElement) {
  const field = button.closest("form, .chat")?.querySelector<HTMLTextAreaElement>("textarea[name=answer], textarea") ?? null;
  if (!field) return;
  stop();
  const rec = new Recognition();
  rec.lang = state.course?.speech?.lang || document.documentElement.lang || navigator.language;
  rec.continuous = true;
  rec.interimResults = true;
  const base = field.value.replace(/\s+$/, "");
  let done = "";
  const live = button.parentElement!.querySelector<HTMLElement>(".heard") ?? Object.assign(document.createElement("span"), { className: "heard muted" });
  live.setAttribute("aria-live", "polite");
  button.after(live);
  rec.onresult = (e: any) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) done += (done ? " " : "") + t.trim(); else interim += t;
    }
    field.value = [base, done].filter(Boolean).join(base && done ? " " : "");
    field.dispatchEvent(new Event("input", { bubbles: true })); // so drafts are saved as usual
    live.textContent = interim ? `Hearing: ${interim}` : "";
  };
  rec.onerror = (e: any) => {
    live.textContent = e.error === "not-allowed" ? "The microphone is blocked. Allow it in the browser's site settings."
      : e.error === "service-not-allowed" ? (/Safari\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent) ? "Safari needs Siri turned on for this: System Settings → Siri. Or use dictation: press the Fn (Globe) key twice." : "Speech recognition is turned off in this browser.")
      : e.error === "no-speech" ? "Nothing was heard. Try again."
      : e.error === "network" ? "The browser could not reach its speech service. Check the connection, or use your computer's dictation."
      : `Speech stopped (${e.error}).`;
  };
  rec.onend = () => {
    button.setAttribute("aria-pressed", "false");
    button.classList.remove("on");
    if (active?.rec === rec) active = null;
    if (live.textContent?.startsWith("Hearing")) live.textContent = "";
    field.focus();
  };
  active = { rec, button };
  button.setAttribute("aria-pressed", "true");
  button.classList.add("on");
  live.textContent = "Listening… press again to stop.";
  rec.start();
}

const isMac = () => /Mac/.test(navigator.platform || navigator.userAgent);
/** Where the browser has no speech recognition: the computer's own dictation types into any field. */
function noSpeech(button: HTMLButtonElement) {
  if (button.parentElement!.querySelector(".speechask")) return;
  const how = isMac() ? "press the Fn (Globe) key twice" : /Win/.test(navigator.userAgent) ? "press Windows key + H" : "use your system's dictation";
  const id = "speechhelp-" + Math.random().toString(36).slice(2, 8);
  button.insertAdjacentHTML("afterend", `<div class="speechask notice" role="note" id="${id}"><p>This browser cannot turn speech into text by itself. Click in the answer box and ${how} to dictate with your computer instead, or open the course in Chrome, Edge or Safari.</p>
    <div class="row"><button type="button" class="quiet" data-mic-no>Close</button></div></div>`);
  const field = button.closest("form, .chat")?.querySelector<HTMLTextAreaElement>("textarea");
  if (field) { field.setAttribute("aria-describedby", id); field.focus(); }
  else button.parentElement!.querySelector<HTMLElement>("[data-mic-no]")!.focus();
}

function ask(button: HTMLButtonElement) {
  if (button.parentElement!.querySelector(".speechask")) return;
  button.insertAdjacentHTML("afterend", `<div class="speechask notice" role="group" aria-label="About speaking">
    <p>Your browser turns speech into text, not this app: ${where()}. Nothing is recorded here; only the text you send is kept.</p>
    <div class="row"><button type="button" data-mic-ok>Use the microphone</button><button type="button" class="quiet" data-mic-no>Not now</button></div></div>`);
  button.parentElement!.querySelector<HTMLElement>("[data-mic-ok]")!.focus();
}

document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const ok = t.closest("[data-mic-ok], [data-mic-no]");
  if (ok) {
    const box = ok.closest(".speechask")!, button = box.previousElementSibling as HTMLButtonElement;
    document.querySelector(`[aria-describedby="${box.id}"]`)?.removeAttribute("aria-describedby");
    box.remove();
    if (ok.hasAttribute("data-mic-ok")) { store("speech-ok", true); start(button); } else button.focus();
    return;
  }
  const button = t.closest<HTMLButtonElement>("[data-mic]");
  if (!button) return;
  if (active?.button === button) return stop();
  if (!canSpeak()) return noSpeech(button);
  if (!stored("speech-ok", false)) return ask(button);
  start(button);
});
// Escape closes a notice and puts focus back on its button.
document.addEventListener("keydown", (e) => {
  const box = e.key === "Escape" ? (e.target as HTMLElement).closest?.(".speechask") : null;
  if (!box) return;
  e.stopPropagation();
  const button = box.previousElementSibling as HTMLButtonElement;
  box.remove();
  button.focus();
}, true); // before the chat panel, whose Escape would close the whole chat
// Leaving the page or the lesson ends listening.
window.addEventListener("hashchange", stop);
