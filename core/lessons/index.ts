// Prepares the learner's next session in the background, one per course at a time. Finished steps are saved, so
// stopping or an error costs only the step that was running.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AiError, type Ai } from "../ai/engine.ts";
import { loadCourse, loadLessons } from "../domain/course.ts";
import { openGaps, studiedSoFar } from "../domain/progress.ts";
import { AppError } from "../errors.ts";
import { locked, readJson, saveJson } from "../storage/files.ts";
import { loadAnswers, loadProgress, loadWritten, saveWritten, writtenDir, type Space } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { assemble, check, correct, write, type Brief } from "./write.ts";

/** What the learner said about themselves, for choosing examples and level. Private to this computer and the AI asked. */
async function profile(s: Space): Promise<string> {
  const about = await readJson(path.join(s.dataDir, "profile.json"));
  if (about) return [about.background, `Goal: ${about.goal}`, `Why: ${about.reason}`, ...(about.level ? [`Knew at the start: ${about.level}`, `Wants to get to: ${about.target}`, `Likes to learn by: ${about.approach}`] : []), ...(about.answers ?? []).map((a: Json) => `${a.question} ${a.answer}`)].join("\n").slice(0, 8000);
  return (await readFile(path.join(s.dataDir, "profile.md"), "utf8").catch(() => "")).slice(0, 8000);
}

async function brief(s: Space): Promise<Brief> {
  const [course, progress, answers] = await Promise.all([loadCourse(s), loadProgress(s), loadAnswers(s)]);
  for (const phase of course.phases) for (let k = 1; k <= phase.sessions; k++) {
    const session = `${phase.id}-s${k}`;
    if (Object.hasOwn(progress.sessions, session)) continue;
    if (phase.plan.some((e: Json) => e.id === session && e.lesson)) throw new AppError(409, "Your next session is already written");
    const lessons = await loadLessons(s, course), topics = new Map(studiedSoFar(lessons, progress, answers).map((l) => [l.title, l.topics]));
    const past = course.phases.flatMap((p: Json) => p.plan).filter((e: Json) => Object.hasOwn(progress.sessions, e.id)).slice(-40)
      .map((e: Json) => ({ title: e.title, kind: e.kind, topics: (topics.get(e.title) ?? []).slice(0, 6) }));
    return { course, phase, k, session, checkpoint: k === phase.sessions, past, gaps: openGaps(progress).map((g) => g.topic), profile: await profile(s) };
  }
  throw new AppError(409, "Every session of this course is done");
}

const STEPS = ["Writing the session", "Checking its facts and answers", "Correcting what the check found"];
type Job = { session: string; step: number; stop: AbortController };

export type LessonDesk = ReturnType<typeof createLessonDesk>;
export function createLessonDesk(ai: Ai) {
  const jobs = new Map<string, Job>(), errors = new Map<string, string>();

  async function work(s: Space, b: Brief, job: Job) {
    const draftFile = path.join(writtenDir(s), "drafts", `${b.session}.json`);
    const d: Json = (await readJson(draftFile).catch(() => null)) ?? {};
    d.lesson ??= await write(ai, b, job.stop.signal);
    await saveJson(draftFile, d);
    job.step = 1;
    d.check ??= await check(ai, b, d.lesson, job.stop.signal);
    await saveJson(draftFile, d);
    if (d.check.issues.length) { job.step = 2; d.lesson = await correct(ai, b, d.lesson, d.check.issues, job.stop.signal); }
    const { markdown, entry } = assemble(b, d.lesson, d.check.reading);
    await mkdir(path.join(writtenDir(s), "lessons"), { recursive: true });
    await writeFile(path.join(writtenDir(s), entry.lesson), markdown);
    await locked(async () => { const w = await loadWritten(s); w.sessions[b.session] = entry; await saveWritten(s, w); });
    await rm(draftFile, { force: true });
  }

  return {
    status(s: Space): Json {
      const job = jobs.get(s.id);
      return { running: job ? { session: job.session, steps: STEPS.map((label, i) => ({ label, state: i < job.step ? "done" : i === job.step ? "current" : "pending" })) } : null, error: errors.get(s.id) ?? null };
    },
    async start(s: Space): Promise<Json> {
      if (jobs.has(s.id)) throw new AppError(409, "Your next session is already being written");
      const job: Job = { session: "", step: 0, stop: new AbortController() };
      jobs.set(s.id, job);
      errors.delete(s.id);
      let b: Brief;
      try {
        if (!(await ai.status()).ready) throw new AppError(409, "Connect an AI in Settings first");
        b = await brief(s);
      } catch (err) { jobs.delete(s.id); throw err; }
      job.session = b.session;
      void work(s, b, job).catch((err) => {
        if (err instanceof AiError && err.kind === "stopped") return;
        if (!(err instanceof AiError)) console.error(err);
        errors.set(s.id, err instanceof AiError ? err.message : "something went wrong in the app; the log has the details");
      }).finally(() => jobs.delete(s.id));
      return this.status(s);
    },
    stop(s: Space) { jobs.get(s.id)?.stop.abort(); return {}; },
  };
}
