// Waiting on the server: how long each request may take before the page stops waiting, the words for a wait that was
// stopped, a Cancel button beside a long AI request, and errors shown right next to the control they belong to.
// Nothing here touches the page until it is called, so the pure parts can be tested on their own.

const MIN = 60_000;
/** Requests that only read or write the learner's files: an answer within seconds, or something is wrong. */
const QUICK = new Set(["note", "draft", "workDraft", "settings", "task", "pace", "session", "gapAdd", "gapResolve", "reopen", "openCourse",
  "chatClear", "chatGap", "flagFound", "bossStart", "bossAnswer", "warmupAnswer", "hint", "workHint", "hours", "lessonWrite", "lessonStop",
  "stopSession", "unlockImport", "exportCourse"]);
/** The server's own limits, copied from core/config.ts (the page cannot read that file; a test checks the copy):
 *  seconds one AI request of each kind may take, and how often a reply in the wrong form is asked for again. */
export const SERVER = { attempts: 3, timeout: { assess: 120, bonus: 300, chat: 180, dispute: 300, work: 300, boss: 600 } };
/** Which kind of AI request each action waits on. */
export const PURPOSE: Record<string, keyof typeof SERVER.timeout> = {
  answer: "assess", review: "assess", dispute: "dispute", workSubmit: "work", bonusCreate: "bonus", bossBuild: "boss", chatSend: "chat",
};
/** A request that waits on the AI may take every try the server allows, each up to its full limit, and then a minute for
 *  saving and the way back, so the page never gives up while the server is still working (and still being paid). */
const aiLimit = (action: string) => SERVER.attempts * SERVER.timeout[PURPOSE[action]] * 1000 + MIN;
/** How long the page waits for a reply to one request. Anything not listed (a course being planned) gets a long wait. */
export function timeoutFor(action: string): number {
  if (PURPOSE[action]) return aiLimit(action);
  if (action === "importCourse") return 5 * MIN; // a large file to read and check
  return QUICK.has(action) ? MIN : 25 * MIN;
}
export const READ_TIMEOUT = MIN;

export const STOPPED = "Stopped. What you wrote is still here, so you can send it again when you are ready.";
export const TIMED_OUT = "This took too long, so the page stopped waiting. What you wrote is still here: try again in a moment.";
export const NO_SERVER = "The tracker server did not answer. Is it still running?";

/** The message for a request that did not get a reply: stopped by the learner, given up on, or no server at all. */
export function failedWait(cancelled: boolean, timedOut: boolean): string {
  return cancelled ? STOPPED : timedOut ? TIMED_OUT : NO_SERVER;
}

/** "0:42", "3:05": how long a wait has taken so far. */
export const elapsed = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** A Cancel button beside a control that waits on the AI. Pass signal to call(); done() takes the button away again
 *  (call it after the control is enabled again: focus on Cancel goes back to the control). */
export function cancellable(control: HTMLElement, label = "Cancel"): { signal: AbortSignal; done: () => void } {
  const stop = new AbortController();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "quiet";
  button.dataset.cancelWait = "";
  button.textContent = label;
  // Disabling a focused button drops focus to the page, so remember the press itself: when the wait ends, focus
  // goes back to the control whether it was pressed here or the learner was still on Cancel.
  let pressed = false;
  button.addEventListener("click", () => { pressed = true; stop.abort(); button.disabled = true; });
  control.after(button);
  return {
    signal: stop.signal,
    done: () => {
      const had = pressed || document.activeElement === button;
      button.remove();
      if (had && control.isConnected && !(control as HTMLButtonElement).disabled) control.focus();
    },
  };
}

/** Where an error about this control is shown: the error line of its own row when it has one, else a line of its own
 *  right after it (after its label, when the control sits inside one). */
function errorLine(control: HTMLElement, make: boolean): HTMLElement | null {
  const row = control.closest(".row")?.querySelector<HTMLElement>(":scope > .error[role=alert]");
  if (row) return row;
  const anchor = control.closest("label") ?? control;
  const next = anchor.nextElementSibling;
  if (next instanceof HTMLElement && next.matches("[data-error-for]")) return next;
  if (!make) return null;
  const line = document.createElement("span");
  line.className = "error";
  line.setAttribute("role", "alert");
  line.dataset.errorFor = "";
  anchor.after(line);
  return line;
}

/** Shows an error next to the control it is about; an empty text clears it. Errors only: role=alert. */
export function showError(control: HTMLElement, text: string | null) {
  const line = errorLine(control, Boolean(text));
  if (!line) return;
  if (text) line.textContent = text;
  else if (line.matches("[data-error-for]")) line.remove();
  else line.textContent = "";
}
