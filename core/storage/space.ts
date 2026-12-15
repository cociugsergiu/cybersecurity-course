// A course space: where one course lives. The pack (plan, lessons) can be shared; the data belongs to the learner.
import path from "node:path";
import { config } from "../config.ts";
import { today } from "../domain/dates.ts";
import type { Answers, Bonus, Fixes, Progress, Written } from "../types.ts";
import { loadJson, saveJson } from "./files.ts";

export type Space = { id: string; packDir: string; dataDir: string };
// Every load* below reads without writing: a missing file gives its empty form, and the first save creates it.

const emptyProgress = (): Progress => ({ version: 1, startDate: today(), plannedPace: config.course.plannedPace, sessions: {}, tasks: {}, exercises: {}, gaps: [], portfolio: [], checkpointsPassed: [] });
const emptyAnswers = (): Answers => ({ version: 1, exercises: {}, notes: {} });
const emptyBonus = (): Bonus => ({ version: 1, labs: [] });
const emptyFixes = (): Fixes => ({ version: 1, exercises: {} });

const at = (s: Space, name: string) => path.join(s.dataDir, name);
export const loadProgress = (s: Space) => loadJson(at(s, "progress.json"), emptyProgress);
export const saveProgress = (s: Space, d: Progress) => saveJson(at(s, "progress.json"), d);
export const loadAnswers = (s: Space) => loadJson(at(s, "answers.json"), emptyAnswers);
export const saveAnswers = (s: Space, d: Answers) => saveJson(at(s, "answers.json"), d);
export const saveBonus = (s: Space, d: Bonus) => saveJson(at(s, "bonus.json"), d);
/** Exercises corrected after a learner showed they were wrong: { exercises: { id: exercise } }. Laid over the lessons on load. */
export const loadFixes = (s: Space) => loadJson(at(s, "fixes.json"), emptyFixes);
export const saveFixes = (s: Space, d: Fixes) => saveJson(at(s, "fixes.json"), d);
export async function loadBonus(s: Space): Promise<Bonus> {
  const b = await loadJson(at(s, "bonus.json"), emptyBonus);
  if (!Array.isArray(b.labs)) b.labs = [];
  return b;
}

/** Sessions and lessons the app prepared for this learner: { sessions: { "p1-s3": { kind, title, tasks, lesson } } }. */
export const writtenDir = (s: Space) => at(s, "written");
export const loadWritten = (s: Space) => loadJson(at(s, "written/written.json"), (): Written => ({ version: 1, sessions: {} }));
export const saveWritten = (s: Space, d: Written) => saveJson(at(s, "written/written.json"), d);
