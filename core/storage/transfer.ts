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
import { loadCourse, loadLessons, validSessionIds } from "../domain/course.ts";
import { readCourseState } from "../domain/state.ts";
import { checkPlan, LESSON_PATH, withDefaults } from "../domain/pack.ts";
import { AppError } from "../errors.ts";
import type { Course, Json } from "../types.ts";
import { inside } from "../paths.ts";
import { createSpace, type Library } from "./library.ts";
import { saveJson } from "./files.ts";
import type { Space } from "./space.ts";

export const FORMAT = "course-studio-course";
export type Kind = "backup" | "course";

/** What belongs to a learner in a course's data folder. The main course's folder also holds the app's own files, so only these go. */
const DATA_FILES = ["progress.json", "answers.json", "work.json", "bonus.json", "fixes.json", "chat.json", "boss.json", "profile.json", "profile.md"];
const DATA_DIRS = ["written"];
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
    // Sessions whose exercises are all finished show as done on the page before progress.json records them; the backup
    // carries them as done too. Worked out in memory, as the page does: exporting writes nothing.
    if (files["data/progress.json"] !== undefined) {
      const done = await loadCourse(s).then(async (c) => (await readCourseState(s, c, await loadLessons(s, c))).progress).catch(() => null);
      if (done) files["data/progress.json"] = JSON.stringify(done, null, 2) + "\n";
    }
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
  let course: Course;
  try { course = withDefaults(JSON.parse(files["pack/course.json"])); } catch { throw new AppError(400, "The course file has no usable plan (pack/course.json)"); }
  checkPlan(course);
  if (names.includes("data/written/written.json")) checkWritten(course, JSON.parse(files["data/written/written.json"]));
  const s = await createSpace(lib, course.title, async (s) => {
    for (const name of names) {
      const [top, ...rest] = name.split("/");
      const target = inside(top === "pack" ? s.packDir : s.dataDir, rest.join("/"), [".md", ".json", ".txt"]); // belt and braces
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, files[name]);
    }
    if (!names.includes("data/progress.json")) await saveJson(path.join(s.dataDir, "imported.json"), { from: file.kind, exported: String(file.exported ?? "").slice(0, 40) });
  });
  return { id: s.id, title: course.title };
}

/**
 * The sessions a backup says the app wrote for the learner (data/written/written.json). They are laid over the plan
 * and their lessons read from the learner's folder, so each must be a real session of this plan with a plain lesson path.
 */
function checkWritten(course: Course, written: Json) {
  const bad = (m: string): never => { throw new AppError(400, `The written sessions in this backup are not valid: ${m}`); };
  if (!written || typeof written !== "object" || Array.isArray(written)) bad("written.json must hold an object");
  const sessions = written.sessions ?? {};
  if (!sessions || typeof sessions !== "object" || Array.isArray(sessions)) bad("its sessions must be an object");
  const ids = validSessionIds(course);
  for (const [id, entry] of Object.entries(sessions) as [string, any][]) {
    const name = JSON.stringify(id).slice(0, 50);
    if (!ids.has(id)) bad(`${name} is not a session of this course`);
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) bad(`${name} must be an object`);
    if (entry.lesson != null) {
      if (typeof entry.lesson !== "string" || !LESSON_PATH.test(entry.lesson)) bad(`the lesson of ${name} is not a plain path to a .md file`);
      inside("/written", entry.lesson, [".md"]); // the same containment check that is made when it is read
    }
  }
}
