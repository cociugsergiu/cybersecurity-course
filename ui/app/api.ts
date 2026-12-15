// The only place the page talks to its server.
import { courseId, state } from "./state.js";

const headers = (): Record<string, string> => (courseId ? { "X-Course": courseId } : {});

/** Reads from the server. null when it refused or did not answer. */
export async function get(path: string): Promise<any | null> {
  try {
    const res = await fetch("/api/" + path, { headers: headers() });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

/** Asks the server to do something. A reply that carries progress updates the page's copy. */
export async function call(action: string, body: object = {}): Promise<{ data: any; error: string | null }> {
  try {
    const res = await fetch("/api/" + action, { method: "POST", headers: { "Content-Type": "application/json", ...headers() }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) return { data: null, error: data.error || "That did not work" };
    if (data.progress) state.progress = data.progress;
    return { data, error: null };
  } catch {
    return { data: null, error: "The tracker server did not answer. Is it still running?" };
  }
}

export const post = async (action: string, body: object) => (await call(action, body)).error;
