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

/** Reads a file that should always exist, creating it on first use. */
export async function loadJson(file: string, empty: () => Json): Promise<Json> {
  const found = await readJson(file);
  if (found) return { ...empty(), ...found };
  const fresh = empty();
  await saveJson(file, fresh);
  return fresh;
}

// Every read-change-write runs through this queue, one at a time.
// Without it, two requests that overlap each load the old file and the second save erases the first.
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
