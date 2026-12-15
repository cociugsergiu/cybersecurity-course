// What this browser remembers for itself: what was on screen last time, scroll positions, the menu. Never course data.
// Each course has its own drawer; the main course keeps the names used before there were others.

let drawer = "";
export const useDrawer = (courseId: string | null) => { drawer = !courseId || courseId === "main" ? "" : `:${courseId}`; };

const name = (key: string, shared: boolean) => "course-tracker-" + key + (shared ? "" : drawer);

/** Reads a value of the same kind as fallback. Anything else, or no storage at all, gives the fallback. */
export function stored<T>(key: string, fallback: T, shared = false): T {
  try {
    const v = JSON.parse(localStorage.getItem(name(key, shared)) || "null");
    return v !== null && typeof v === typeof fallback && Array.isArray(v) === Array.isArray(fallback) ? v : fallback;
  } catch { return fallback; }
}
export function store(key: string, value: unknown, shared = false) {
  try { localStorage.setItem(name(key, shared), JSON.stringify(value)); } catch { /* storage is off: nothing to remember, nothing lost */ }
}
