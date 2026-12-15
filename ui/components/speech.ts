// Speaking instead of typing: a microphone button next to written answers, using the browser's own speech recognition.
// That recognition is not done by this app: Chrome and Edge send the audio to Google or Microsoft, Safari to Apple (or
// keep it on the device). So the first use asks, once per browser, after saying where the audio goes.
// The words land in the text field, where they can be corrected before anything is sent.
import { stored, store } from "../app/browser-store.js";
import { state } from "../app/state.js";

const Recognition: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
export const canSpeak = () => Boolean(Recognition);

/** The button, or nothing where the browser cannot do it. */
export const micButton = (label = "Speak") => canSpeak()
  ? `<button type="button" class="quiet mic" data-mic aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>${label}</span></button>`
  : "";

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
    live.textContent = e.error === "not-allowed" || e.error === "service-not-allowed" ? "The microphone is blocked. Allow it in the browser's site settings." : e.error === "no-speech" ? "Nothing was heard. Try again." : `Speech stopped (${e.error}).`;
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
    box.remove();
    if (ok.hasAttribute("data-mic-ok")) { store("speech-ok", true); start(button); } else button.focus();
    return;
  }
  const button = t.closest<HTMLButtonElement>("[data-mic]");
  if (!button) return;
  if (active?.button === button) return stop();
  if (!stored("speech-ok", false)) return ask(button);
  start(button);
});
// Leaving the page or the lesson ends listening.
window.addEventListener("hashchange", stop);
