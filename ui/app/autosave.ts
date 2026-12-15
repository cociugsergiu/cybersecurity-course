// Fields that save as you type: a short wait after typing stops, a small "Saved" mark beside the field, a few retries
// when a save did not work, and a way to call all of it off when the text is sent for real (an answer, a hand-in).
// Touches the page only through the field it is given, so it can be tested with a stand-in.

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Runs fn once typing under this key has paused for a moment; a new call starts the wait over. */
export function debounce(key: string, fn: () => void, wait = 700) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(fn, wait));
}

/** Each key's current round of saving. Anything from an older round (newer typing, or the text was sent for real)
 *  neither sends, nor marks, nor tries again. */
const rounds = new Map<string, number>();

/** Calls off every save under this key, also one already on its way that would otherwise try again later. Used when
 *  the text is sent for real, so an old draft never lands after it. */
export function cancelSave(key: string) {
  clearTimeout(timers.get(key));
  timers.delete(key);
  rounds.set(key, (rounds.get(key) ?? 0) + 1);
}

/** The small "Saved" mark beside a field that saves as you type: the one already there, or a new one after the field
 *  (after its label, when the field sits inside one, so the mark is not read as part of the field's name). */
function savedMark(field: HTMLElement): HTMLElement {
  const anchor = field.closest("label") ?? field;
  const next = anchor.nextElementSibling;
  if (next instanceof HTMLElement && next.matches(".saved")) return next;
  const mark = document.createElement("span");
  mark.className = "saved muted";
  mark.setAttribute("role", "status");
  anchor.after(mark);
  return mark;
}

export const RETRY_WAIT = 5000;
const TRIES = 4;

/** Saves a field a moment after typing stops, says so beside it, and tries again a few times when it did not work.
 *  New typing starts the wait over; send reads the field when it runs, so a retry sends the latest text. */
export function autosave(key: string, field: HTMLElement, send: () => Promise<{ error: string | null }>) {
  const round = (rounds.get(key) ?? 0) + 1;
  rounds.set(key, round);
  const live = () => rounds.get(key) === round && field.isConnected;
  const attempt = (tries: number) => debounce(key, async () => {
    if (!live()) return;
    const { error } = await send();
    if (!live()) return;
    const mark = savedMark(field);
    if (!error) { mark.textContent = "Saved"; return; }
    if (tries < TRIES) { mark.textContent = "Not saved yet. Trying again…"; attempt(tries + 1); return; }
    mark.textContent = `Not saved: ${error.replace(/\.?$/, ".")} Typing again tries once more.`;
  }, tries ? RETRY_WAIT : 700);
  attempt(0);
}
