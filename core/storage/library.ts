// The course library: which courses exist, and where each one lives.
//
// "main" is the course that ships with the app (or with this repository), with the learner's files directly in the data
// folder. Every other course sits in courses/<id>/ inside the data folder, plan and progress together.
import { mkdir, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { checkPlan, withDefaults } from "../domain/pack.ts";
import { AppError } from "../errors.ts";
import type { Course, Json } from "../types.ts";
import { uniqueId } from "./files.ts";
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

const BUILDING = ".new-"; // a course being made; hidden from the library by COURSE_ID until it is moved into place
const STALE_MS = 24 * 3600_000;
let placing: Promise<unknown> = Promise.resolve();

/**
 * Makes a new course. build() fills a hidden folder beside the others; only when it succeeded is the folder moved into
 * place, in one rename, under a free id. So a failed import or plan leaves nothing half made in the library, and two
 * courses made at the same time with the same title never share a folder.
 */
export async function createSpace(lib: Library, title: string, build: (s: Space) => Promise<void>): Promise<Space> {
  const root = coursesDir(lib);
  await mkdir(root, { recursive: true });
  await sweep(root);
  const tmp = path.join(root, BUILDING + uniqueId());
  await mkdir(tmp);
  try {
    await build({ id: path.basename(tmp), packDir: path.join(tmp, "pack"), dataDir: tmp });
    const place = async () => {
      const base = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "course";
      const taken = new Set(await readdir(root));
      let id = base === "main" ? "main-course" : base;
      let failed = 0;
      for (let n = 2; n < 1000; n++) {
        if (!taken.has(id)) {
          try { await rename(tmp, path.join(root, id)); return own(lib, id); } catch (err: any) {
            // Someone else took it just now: try the next one. EPERM can also mean the folder itself cannot be moved,
            // so after a few of those in a row give up rather than retry for ever and hold up every later course.
            if (!["EEXIST", "ENOTEMPTY", "EPERM"].includes(err.code) || ++failed >= 5) throw err;
          }
        }
        id = `${base}-${n}`;
      }
      throw new AppError(409, "No free name was found for the new course");
    };
    const done = placing.then(place, place); // one at a time, so two courses never pick the same free id
    placing = done.catch(() => {});
    return await done;
  } catch (err) {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

/** Removes what a crash left of courses being made, once they are a day old. */
async function sweep(root: string) {
  for (const n of await readdir(root).catch(() => [] as string[])) {
    if (!n.startsWith(BUILDING)) continue;
    const at = await stat(path.join(root, n)).then((x) => x.mtimeMs, () => Date.now());
    if (Date.now() - at > STALE_MS) await rm(path.join(root, n), { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * A short entry for the Courses page. A course whose plan cannot be used is listed as broken, with the reason, so it
 * neither hides the rest nor half works.
 */
export async function describe(s: Space): Promise<Json> {
  let raw: Json | null = null, course: Course;
  try {
    raw = JSON.parse(await readFile(path.join(s.packDir, "course.json"), "utf8")) as Json; // checked just below
    course = checkPlan(withDefaults(raw));
  } catch (err: any) {
    const reason = err instanceof SyntaxError ? "its course.json is not valid JSON" : err instanceof AppError ? err.message : "its course.json cannot be read";
    console.error(`Course ${s.id} is broken: ${reason}`);
    const title = typeof raw?.title === "string" && raw.title.trim() ? raw.title.trim().slice(0, 120) : s.id;
    return { id: s.id, title, broken: reason.slice(0, 300), subject: "", style: null, hue: null, sessions: 0, done: 0 };
  }
  const progress = await readFile(path.join(s.dataDir, "progress.json"), "utf8").then(JSON.parse).catch(() => ({}));
  const sessions = progress && typeof progress.sessions === "object" ? progress.sessions : {};
  return {
    id: s.id, title: course.title, subject: course.subject, style: course.theme.style, hue: course.theme.hue,
    sessions: course.phases.reduce((n: number, p) => n + p.sessions, 0), done: Object.keys(sessions ?? {}).length,
  };
}
