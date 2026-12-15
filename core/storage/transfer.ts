// Moving a course between computers, or giving it to someone else. One JSON file holds text files by path:
//
//   backup   the plan and lessons, and everything the learner did: progress, answers, labs, corrections, chat, work
//   course   the plan and the shared lessons only, nothing personal: what to give a friend
//
// Importing always makes a new course; it never writes over one that exists. The file comes from outside, so every
// path and size is checked before anything is written.
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { config } from "../config.ts";
import { checkPlan, withDefaults } from "../domain/pack.ts";
import { AppError } from "../errors.ts";
import type { Json } from "../types.ts";
import { newSpace, type Library } from "./library.ts";
import { saveJson } from "./files.ts";
import type { Space } from "./space.ts";

export const FORMAT = "course-studio-course";
export type Kind = "backup" | "course";

/** What belongs to a learner in a course's data folder. The main course's folder also holds the app's own files, so only these go. */
const DATA_FILES = ["progress.json", "answers.json", "bonus.json", "fixes.json", "chat.json", "boss.json", "profile.json", "profile.md"];
const DATA_DIRS = ["written", "work"];
/** A safe relative path: plain names, no dot at the start of any part, a text extension. */
const SAFE = /^([a-z0-9][a-z0-9._-]{0,80}\/){0,6}[a-z0-9][a-z0-9._-]{0,120}\.(json|md|txt)$/i;

async function walk(root: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(path.join(root, rel), { withFileTypes: true }).catch(() => [])) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory() && !e.name.startsWith(".")) out.push(...(await walk(root, p)));
    else if (e.isFile() && SAFE.test(p)) out.push(p);
  }
  return out;
}

export async function exportCourse(s: Space, kind: Kind): Promise<Json> {
  if (!config.transfer.enabled) throw new AppError(404, "Unknown action");
  const files: Record<string, string> = {};
  let total = 0;
  const add = async (key: string, file: string) => {
    const size = (await stat(file)).size;
    if (size > config.transfer.maxFileBytes) return; // a huge file is no course text; leave it out rather than fail
    total += size;
    if (total > config.transfer.maxBytes) throw new AppError(413, "This course is too large to export in one file");
    files[key] = await readFile(file, "utf8");
  };
  for (const p of await walk(s.packDir)) await add(`pack/${p}`, path.join(s.packDir, p));
  if (kind === "backup") {
    for (const f of DATA_FILES) if (existsSync(path.join(s.dataDir, f))) await add(`data/${f}`, path.join(s.dataDir, f));
    for (const d of DATA_DIRS) for (const p of await walk(path.join(s.dataDir, d))) await add(`data/${d}/${p}`, path.join(s.dataDir, d, p));
  }
  const course = JSON.parse(files["pack/course.json"] ?? "{}");
  return { format: FORMAT, version: 1, kind, exported: new Date().toISOString(), title: String(course.title ?? "Course"), files };
}

/** Checks a file someone handed in, and makes a new course from it. */
export async function importCourse(lib: Library, file: Json): Promise<{ id: string; title: string }> {
  if (!config.transfer.enabled) throw new AppError(404, "Unknown action");
  if (!file || file.format !== FORMAT) throw new AppError(400, "This is not a course file from this app");
  if (file.version !== 1) throw new AppError(400, "This course file comes from a newer version of the app");
  if (!["backup", "course"].includes(file.kind)) throw new AppError(400, "Unknown kind of course file");
  const files = file.files;
  if (!files || typeof files !== "object" || Array.isArray(files)) throw new AppError(400, "The course file has no files in it");
  const names = Object.keys(files);
  if (names.length > config.transfer.maxFiles) throw new AppError(400, "The course file has too many files");
  for (const name of names) {
    const [top, ...rest] = name.split("/"), rel = rest.join("/");
    const text = files[name];
    if (typeof text !== "string" || text.length > config.transfer.maxFileBytes) throw new AppError(400, `${name.slice(0, 80)} is not a text file of a usable size`);
    if (!SAFE.test(rel) || (top !== "pack" && top !== "data")) throw new AppError(400, `${name.slice(0, 80)} is not a place a course file may go`);
    if (top === "data" && !(DATA_FILES.includes(rel) || DATA_DIRS.some((d) => rel.startsWith(d + "/")))) throw new AppError(400, `${name.slice(0, 80)} is not a course data file`);
    if (top === "data" && file.kind === "course") throw new AppError(400, "A shared course must not carry anyone's progress");
    if (rel.endsWith(".json")) { try { JSON.parse(text); } catch { throw new AppError(400, `${name.slice(0, 80)} is not valid JSON`); } }
  }
  let course: Json;
  try { course = withDefaults(JSON.parse(files["pack/course.json"])); } catch { throw new AppError(400, "The course file has no usable plan (pack/course.json)"); }
  checkPlan(course);
  const s = await newSpace(lib, course.title);
  for (const name of names) {
    const [top, ...rest] = name.split("/");
    const target = path.resolve(top === "pack" ? s.packDir : s.dataDir, ...rest);
    if (!target.startsWith((top === "pack" ? s.packDir : s.dataDir) + path.sep)) throw new AppError(400, "Bad path"); // belt and braces
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, files[name]);
  }
  if (!names.includes("data/progress.json")) await saveJson(path.join(s.dataDir, "imported.json"), { from: file.kind, exported: String(file.exported ?? "").slice(0, 40) });
  return { id: s.id, title: course.title };
}
