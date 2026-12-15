// The only place the page talks to its server. Every request has a time limit (app/wait.ts), so a page never waits
// forever; a long AI request can also be stopped by the learner (pass the signal of cancellable()).
// Plain data only: no page, no state of its own beyond which course to ask about. state.ts tells it that, and takes
// the progress a reply carries, so this file imports nothing of the page.
import { failedWait, READ_TIMEOUT, timeoutFor } from "./wait.js";

let course: string | null = null;
let progressSeen: (progress: any) => void = () => {};
/** The course every request is about (sent as X-Course). Set by state.ts when the course data is loaded. */
export const useCourse = (id: string | null) => { course = id; };
/** Who keeps the page's copy of progress: state.ts. */
export const onProgress = (fn: (progress: any) => void) => { progressSeen = fn; };

const headers = (): Record<string, string> => (course ? { "X-Course": course } : {});

/** Reads from the server. null when it refused or did not answer. */
export async function get(path: string): Promise<any | null> {
  try {
    const res = await fetch("/api/" + path, { headers: headers(), signal: AbortSignal.timeout(READ_TIMEOUT) });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

/** One signal that fires when either does. AbortSignal.any where the browser has it (Safari 17.4, Firefox 124, Chrome
 *  116), else a controller that listens to both, so an older browser still gets its Cancel and its time limit. */
export function either(a: AbortSignal, b: AbortSignal): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any([a, b]);
  const both = new AbortController();
  const stop = () => both.abort();
  for (const s of [a, b]) { if (s.aborted) stop(); else s.addEventListener("abort", stop, { once: true }); }
  return both.signal;
}

/** Asks the server to do something. A reply that carries progress updates the page's copy. signal: the learner's Cancel. */
export async function call(action: string, body: object = {}, signal?: AbortSignal): Promise<{ data: any; error: string | null }> {
  const limit = AbortSignal.timeout(timeoutFor(action));
  try {
    const res = await fetch("/api/" + action, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers() }, body: JSON.stringify(body),
      signal: signal ? either(signal, limit) : limit,
    });
    const data = await res.json();
    if (!res.ok) return { data: null, error: data.error || "That did not work" };
    if (data.progress) progressSeen(data.progress);
    return { data, error: null };
  } catch {
    return { data: null, error: failedWait(Boolean(signal?.aborted), limit.aborted) };
  }
}

export const post = async (action: string, body: object) => (await call(action, body)).error;
