// Safe JSON files: a crash never leaves a half-written one, and changes run one at a time.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { AppError } from "../errors.ts";
import type { Json } from "../types.ts";

let writes = 0;
export const uniqueId = () => Date.now().toString(36) + (++writes).toString(36);

export async function saveJson(file: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${++writes}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + "\n");
  await rename(tmp, file);
}

/** Reads a file, filling in anything missing from empty(). Returns null when there is no such file. */
export async function readJson(file: string): Promise<Json | null> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (err: any) {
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
export function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}
