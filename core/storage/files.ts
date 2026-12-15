// Safe JSON files: a crash never leaves a half-written one, changes run one at a time, and a change never overwrites
// an edit someone else made meanwhile (the Claude Code mentor edits the same files): it is done again on the new file.
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError } from "../errors.ts";
import type { Json } from "../types.ts";

let writes = 0;
export const uniqueId = () => Date.now().toString(36) + (++writes).toString(36);

/** What one locked change has read so far, to see before its first save whether any of it changed on disk. */
type Run = { read: Map<string, string | null>; saved: boolean };
const run = new AsyncLocalStorage<Run>();
class Changed extends Error {}

const current = (file: string) => readFile(file, "utf8").catch((err) => (err.code === "ENOENT" ? null : Promise.reject(err)));

export async function saveJson(file: string, data: unknown): Promise<void> {
  const r = run.getStore();
  if (r && !r.saved) {
    // Before anything of this change is written: if a file it read has changed since, start the change over.
    for (const [f, text] of r.read) if ((await current(f)) !== text) throw new Changed(f);
    r.saved = true;
  }
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${++writes}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + "\n");
  await rename(tmp, file);
}

/** Reads a file, filling in anything missing from empty(). Returns null when there is no such file. */
export async function readJson(file: string): Promise<Json | null> {
  try {
    const text = await readFile(file, "utf8");
    const r = run.getStore();
    if (r && !r.read.has(file)) r.read.set(file, text);
    return JSON.parse(text);
  } catch (err: any) {
    if (err.code === "ENOENT") { const r = run.getStore(); if (r && !r.read.has(file)) r.read.set(file, null); }
    if (err instanceof SyntaxError) throw new AppError(500, `${path.basename(path.dirname(file))}/${path.basename(file)} is not valid JSON. Fix it by hand or restore it from a backup.`);
    if (err.code !== "ENOENT") throw err;
    return null;
  }
}

/** Reads a file that should always exist, with empty() filling in what is missing. A missing file is not created:
 *  reading never writes, so looking at a page changes nothing on disk. The first save creates it. */
export async function loadJson<T extends object>(file: string, empty: () => T): Promise<T> {
  const found = await readJson(file), fresh = empty();
  if (found === null) return fresh;
  // A hand-edited file of the wrong shape is refused with its name, rather than failing somewhere later or being
  // replaced by an empty one on the next save.
  const kind = (v: unknown) => (Array.isArray(v) ? "list" : v && typeof v === "object" ? "object" : "value");
  const name = `${path.basename(path.dirname(file))}/${path.basename(file)}`;
  if (kind(found) !== "object") throw new AppError(500, `${name} must hold a JSON object. Fix it by hand or restore it from a backup.`);
  const out: Json = { ...fresh, ...found };
  for (const [key, value] of Object.entries(fresh)) {
    if (kind(value) === "value") continue;
    if (found[key] === null) out[key] = value; // null for a list or object counts as empty
    else if (found[key] !== undefined && kind(found[key]) !== kind(value)) throw new AppError(500, `In ${name}, "${key}" must be ${kind(value) === "list" ? "a list" : "an object"}. Fix it by hand or restore it from a backup.`);
  }
  return out as T; // the top-level lists and objects are checked above; what is inside them is trusted as T says
}

// Every read-change-write runs through this queue, one at a time.
// Without it, two requests that overlap each load the old file and the second save erases the first.
//
// What it does and does not cover:
// - There is one queue for the whole app, not one per course or file. Changes are small and fast, so this is simple
//   and safe; anything slow (an AI call) must happen before locked(), never inside it.
// - locked() must not be called inside another locked(): the inner one waits for the outer, which waits for it.
// - Only files read through readJson (and so loadJson and the load* helpers) are checked for edits made meanwhile.
//   Files read with readFile directly (course.json, lesson Markdown, profile.md, the task of a work session, the
//   library's short descriptions) are not: the app never writes those inside a change, so a change cannot overwrite
//   an edit to them. Anything that is read and then saved inside locked() must go through readJson.
// - Writes outside locked() (a lesson file, a plan draft, a new course being built) go to files no change reads.
let queue: Promise<unknown> = Promise.resolve();
// A file changed by someone else between reading and saving starts the change over, up to three times.
export function locked<T>(fn: () => Promise<T>): Promise<T> {
  const attempt = async (): Promise<T> => {
    for (let n = 1; ; n++) {
      const r: Run = { read: new Map(), saved: false };
      try { return await run.run(r, fn); } catch (err) {
        if (!(err instanceof Changed)) throw err;
        if (n >= 3) throw new AppError(409, "A file kept changing while this was being saved. Try again in a moment.");
      } finally { r.saved = true; } // anything this change left running checks nothing more
    }
  };
  const done = queue.then(attempt, attempt);
  queue = done.catch(() => {});
  return done;
}
