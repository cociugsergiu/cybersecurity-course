// The course library: which courses exist, and where each one lives.
//
// "main" is the course that ships with the app (or with this repository), with the learner's files directly in the data
// folder. Every other course sits in courses/<id>/ inside the data folder, plan and progress together.
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { withDefaults } from "../domain/pack.ts";
import { AppError } from "../errors.ts";
import type { Json } from "../types.ts";
import type { Space } from "./space.ts";

export type Library = { packDir: string; dataDir: string };
export const COURSE_ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

export const coursesDir = (lib: Library) => path.join(lib.dataDir, "courses");
const own = (lib: Library, id: string): Space => ({ id, packDir: path.join(coursesDir(lib), id, "pack"), dataDir: path.join(coursesDir(lib), id) });
const hasPlan = (s: Space) => existsSync(path.join(s.packDir, "course.json"));

export async function listSpaces(lib: Library): Promise<Space[]> {
  const main: Space = { id: "main", packDir: lib.packDir, dataDir: lib.dataDir };
  const names = await readdir(coursesDir(lib)).catch(() => [] as string[]);
  return [main, ...names.filter((n) => COURSE_ID.test(n) && n !== "main").sort().map((n) => own(lib, n))].filter(hasPlan);
}

/** Looks a course up by id. The id comes from the browser, so it is checked before it becomes part of a path. */
export function spaceFor(lib: Library, id: string): Space {
  const s = id === "main" ? { id, packDir: lib.packDir, dataDir: lib.dataDir } : COURSE_ID.test(id) ? own(lib, id) : null;
  if (!s || !hasPlan(s)) throw new AppError(404, "No such course");
  return s;
}

export async function newSpace(lib: Library, title: string): Promise<Space> {
  const base = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "course";
  const taken = new Set(await readdir(coursesDir(lib)).catch(() => [] as string[]));
  let id = base === "main" ? "main-course" : base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return own(lib, id);
}

/** A short entry for the Courses page. A broken course is skipped, so one bad file cannot hide the rest. */
export async function describe(s: Space): Promise<Json | null> {
  try {
    const course = withDefaults(JSON.parse(await readFile(path.join(s.packDir, "course.json"), "utf8")));
    const progress = await readFile(path.join(s.dataDir, "progress.json"), "utf8").then(JSON.parse, () => ({}));
    return {
      id: s.id, title: course.title, subject: course.subject, style: course.theme.style, hue: course.theme.hue,
      sessions: course.phases.reduce((n: number, p: Json) => n + p.sessions, 0), done: Object.keys(progress.sessions ?? {}).length,
    };
  } catch (err: any) { console.error(`Skipping course ${s.id}: ${err.message}`); return null; }
}
