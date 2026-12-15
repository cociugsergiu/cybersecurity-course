// The course plan and its lessons, read from a course pack.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Space } from "../storage/space.ts";
import { loadBonus } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { emptyState, loadLesson, type Exercise, type ExState } from "./exercises.ts";

export const loadCourse = async (s: Space): Promise<Json> => JSON.parse(await readFile(path.join(s.packDir, "course.json"), "utf8"));

export function validSessionIds(course: Json): Set<string> {
  const ids = new Set<string>();
  for (const p of course.phases) for (let k = 1; k <= p.sessions; k++) ids.add(`${p.id}-s${k}`);
  return ids;
}

export type LessonInfo = { session: string; title: string; kind: string; checkpoint: boolean; markdown: string; exercises: Exercise[] };

/** Every session that has a lesson file, with its exercises. */
export async function loadLessons(s: Space, course: Json): Promise<LessonInfo[]> {
  const out: LessonInfo[] = [];
  const seen = new Set<string>();
  for (const p of course.phases) for (const entry of p.plan ?? []) {
    if (!entry.lesson) continue;
    try {
      const lesson = await loadLesson(s.packDir, entry.lesson);
      const repeat = lesson.exercises.find((e) => seen.has(e.id)); // ids key the saved answers, so they must be unique in the whole course
      if (repeat) throw new Error(`exercise id ${repeat.id} is already used in another lesson`);
      lesson.exercises.forEach((e) => seen.add(e.id));
      out.push({ session: entry.id, title: String(entry.title ?? ""), kind: String(entry.kind ?? ""), checkpoint: entry.id === `${p.id}-s${p.sessions}`, ...lesson });
    } catch (err: any) { console.error(`Skipping lesson for ${entry.id}: ${err.message}`); }
  }
  return out;
}

/** Bonus labs, shaped like lessons so the exercise actions treat both the same way. */
export async function bonusLessons(s: Space): Promise<LessonInfo[]> {
  return (await loadBonus(s)).labs.filter((l: Json) => Array.isArray(l.exercises)).map((l: Json) => ({
    session: String(l.id), title: `Bonus lab: ${l.title}`, kind: "bonus", checkpoint: false, markdown: "", exercises: l.exercises,
  }));
}

export const stateOf = (answers: Json, id: string): ExState => ({ ...emptyState(), ...(answers.exercises[id] ?? {}) });
