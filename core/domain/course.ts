// The course plan and its lessons, read from a course pack.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { AppError } from "../errors.ts";
import type { Space } from "../storage/space.ts";
import { loadBonus, loadFixes, loadWritten, writtenDir } from "../storage/space.ts";
import type { Answers, Course, Json, PlanEntry } from "../types.ts";
import { checkPlan, withDefaults } from "./pack.ts";
import { emptyState, loadLesson, type Exercise, type ExState } from "./exercises.ts";

/**
 * The plan, with defaults filled in. Sessions the app prepared itself (core/lessons/) are private to the learner and kept
 * beside their progress in written.json; they are laid over the shared plan here, without changing it.
 */
export async function loadCourse(s: Space): Promise<Course> {
  const text = await readFile(path.join(s.packDir, "course.json"), "utf8");
  let raw: Json;
  try { raw = JSON.parse(text); } catch { throw new AppError(500, "This course's course.json is not valid JSON. Fix it by hand or restore it from a backup."); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AppError(500, "This course's course.json must hold a JSON object.");
  const course = checkPlan(withDefaults(raw));
  const written = (await loadWritten(s)).sessions;
  for (const p of course.phases) {
    // What the work is judged by, and hints not asked for yet, never leave the server: see core/lessons/work.ts.
    const own = Object.entries(written).filter(([id]) => id.startsWith(p.id + "-s")).map(([id, { criteria, hints, ...entry }]) => ({ ...entry, id, own: true }));
    // A lesson is only written here while the plan has none, so the learner's answers belong to their own copy.
    p.plan = [...(p.plan ?? []).filter((e: PlanEntry) => !own.some((o) => o.id === e.id)), ...own];
  }
  return course;
}

export function validSessionIds(course: Course): Set<string> {
  const ids = new Set<string>();
  for (const p of course.phases) for (let k = 1; k <= p.sessions; k++) ids.add(`${p.id}-s${k}`);
  return ids;
}

/** Lays corrected exercises over the ones in the files. A correction must keep the exercise's id and type. */
async function withFixes<T extends { exercises: Exercise[] }>(s: Space, lessons: T[]): Promise<T[]> {
  const fixes = (await loadFixes(s)).exercises ?? {};
  if (!Object.keys(fixes).length) return lessons;
  for (const l of lessons) l.exercises = l.exercises.map((e) => (fixes[e.id]?.type === e.type ? { ...fixes[e.id], id: e.id, fixed: true } : e));
  return lessons;
}

export type LessonInfo = { session: string; title: string; kind: string; checkpoint: boolean; markdown: string; exercises: Exercise[] };

/** Every session that has a lesson file, with its exercises. */
export async function loadLessons(s: Space, course: Course): Promise<LessonInfo[]> {
  const out: LessonInfo[] = [];
  const seen = new Set<string>();
  for (const p of course.phases) for (const entry of p.plan ?? []) {
    if (!entry.lesson) continue;
    try {
      const lesson = await loadLesson(entry.own ? writtenDir(s) : s.packDir, entry.lesson);
      const repeat = lesson.exercises.find((e) => seen.has(e.id)); // ids key the saved answers, so they must be unique in the whole course
      if (repeat) throw new Error(`exercise id ${repeat.id} is already used in another lesson`);
      lesson.exercises.forEach((e) => seen.add(e.id));
      out.push({ session: entry.id, title: String(entry.title ?? ""), kind: String(entry.kind ?? ""), checkpoint: entry.id === `${p.id}-s${p.sessions}`, ...lesson });
    } catch (err: any) { console.error(`Skipping lesson for ${entry.id}: ${err.message}`); }
  }
  return withFixes(s, out);
}

/** Bonus labs, shaped like lessons so the exercise actions treat both the same way. */
export async function bonusLessons(s: Space): Promise<LessonInfo[]> {
  return withFixes(s, (await loadBonus(s)).labs.filter((l) => Array.isArray(l.exercises)).map((l) => ({
    session: String(l.id), title: `Bonus lab: ${l.title}`, kind: "bonus", checkpoint: false, markdown: "", exercises: l.exercises,
  })));
}

export const stateOf = (answers: Answers, id: string): ExState => ({ ...emptyState(), ...(answers.exercises[id] ?? {}) });
