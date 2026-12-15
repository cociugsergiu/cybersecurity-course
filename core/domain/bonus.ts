// Bonus labs: unlocked by hidden finds, built from the learner's own gaps, kept in their private folder.
import { writeBonus } from "../ai/bonus.ts";
import { AiError, type Ai } from "../ai/engine.ts";
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { locked } from "../storage/files.ts";
import { loadAnswers, loadBonus, loadProgress, saveBonus, type Space } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { loadCourse, loadLessons, stateOf } from "./course.ts";
import { today } from "./dates.ts";
import { finished, publicView, status, type Exercise } from "./exercises.ts";
import { openGaps, studiedSoFar } from "./progress.ts";

const PER_LAB = config.bonus.findsPerLab;
const building = new Set<string>(); // course ids with a lab on the way

/** Where the learner stands: how many labs the finds have unlocked, and each lab's progress. */
export function bonusSummary(s: Space, bonus: Json, progress: Json, answers: Json): Json {
  return {
    perLab: PER_LAB, unlocked: Math.floor((Number(progress.flagsFound) || 0) / PER_LAB), generating: building.has(s.id),
    labs: bonus.labs.map((l: Json) => ({
      id: l.id, n: l.n, title: l.title, minutes: l.minutes, total: l.exercises.length,
      done: l.exercises.filter((e: Exercise) => finished(status(e, stateOf(answers, e.id)))).length,
    })),
  };
}

export async function bonusView(s: Space, id: string | null): Promise<Json> {
  const lab = (await loadBonus(s)).labs.find((l: Json) => l.id === id);
  if (!lab) throw new AppError(404, "No such bonus lab");
  const answers = await loadAnswers(s);
  const exercises = lab.exercises.map((e: Exercise) => publicView(e, stateOf(answers, e.id)));
  const complete = exercises.every((e: Json) => finished(e.status));
  // The fun fact is the prize at the end: it stays here until every exercise is finished.
  return { session: lab.id, n: lab.n, title: lab.title, story: lab.story, minutes: lab.minutes, exercises, complete, funFact: complete ? { title: lab.funFactTitle, text: lab.funFact } : null };
}

/** The collection book: every lab's card, with its fun fact once the lab is finished, and how far the next unlock is. */
export async function collection(s: Space): Promise<Json> {
  if (!config.collection.enabled) throw new AppError(404, "Unknown action");
  const [bonus, progress, answers] = await Promise.all([loadBonus(s), loadProgress(s), loadAnswers(s)]);
  const flags = Number(progress.flagsFound) || 0, unlocked = Math.floor(flags / PER_LAB);
  const cards = bonus.labs.map((l: Json) => {
    const done = l.exercises.filter((e: Exercise) => finished(status(e, stateOf(answers, e.id)))).length, complete = done === l.exercises.length;
    return { id: l.id, n: l.n, title: l.title, created: l.created, done, total: l.exercises.length, complete, ...(complete ? { factTitle: l.funFactTitle, fact: l.funFact } : {}) };
  });
  return { cards, waiting: Math.max(0, unlocked - bonus.labs.length), perLab: PER_LAB, toNext: PER_LAB - (flags % PER_LAB) };
}

/** Builds the next lab, once the finds have unlocked it. Takes a minute or two. */
export async function createBonus(s: Space, ai: Ai): Promise<{ id: string }> {
  if (building.has(s.id)) throw new AppError(409, "A bonus lab is already being built. Give it a moment.");
  building.add(s.id);
  try {
    const [progress, answers, bonus, course] = await Promise.all([loadProgress(s), loadAnswers(s), loadBonus(s), loadCourse(s)]);
    const n = bonus.labs.length + 1;
    if (Math.floor((Number(progress.flagsFound) || 0) / PER_LAB) < n) throw new AppError(409, `Bonus lab ${n} unlocks at ${n * PER_LAB} ${course.labels.finds}`);
    const studied = studiedSoFar(await loadLessons(s, course), progress, answers);
    if (!studied.length) throw new AppError(409, "Finish your first lesson, then the bonus lab has something to build on.");
    let lab;
    try { lab = await writeBonus(ai, { course, n, studied, gaps: openGaps(progress), previous: bonus.labs.map((l: Json) => String(l.title)) }); }
    catch (err) {
      if (err instanceof AiError) throw new AppError(503, `The lab could not be built (${err.message}). Try again in a moment.`);
      throw err;
    }
    return await locked(async () => {
      const fresh = await loadBonus(s);
      if (fresh.labs.length + 1 !== n) throw new AppError(409, "Another bonus lab was added meanwhile");
      const id = `bonus-${n}`;
      fresh.labs.push({ id, n, created: today(), ...lab });
      await saveBonus(s, fresh);
      return { id };
    });
  } finally { building.delete(s.id); }
}
