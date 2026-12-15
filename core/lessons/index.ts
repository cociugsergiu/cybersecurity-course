// Prepares the learner's next session in the background, one per course at a time. Finished steps are saved, so
// stopping or an error costs only the step that was running.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AiError, type Ai } from "../ai/engine.ts";
import { loadCourse, loadLessons } from "../domain/course.ts";
import { openGaps, studiedSoFar } from "../domain/progress.ts";
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { inside } from "../paths.ts";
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

/**
 * What the writer needs for the next session. ahead: the session after the one the learner has open now, written while
 * they study it. Returns null when there is nothing to write ahead: the open session has no lesson yet, or the next one has.
 */
async function brief(s: Space, ahead = false): Promise<Brief | null> {
  const [course, progress, answers] = await Promise.all([loadCourse(s), loadProgress(s), loadAnswers(s)]);
  const all = course.phases.flatMap((phase: Json) => Array.from({ length: phase.sessions }, (_x, i) => ({ phase, k: i + 1, session: `${phase.id}-s${i + 1}` })));
  const written = (x: { phase: Json; session: string }) => x.phase.plan.some((e: Json) => e.id === x.session && e.lesson);
  const open = all.findIndex((x: Json) => !Object.hasOwn(progress.sessions, x.session));
  if (open < 0) { if (ahead) return null; throw new AppError(409, "Every session of this course is done"); }
  const target = ahead ? all[open + 1] : all[open];
  if (ahead && (!written(all[open]) || !target || written(target))) return null;
  if (!ahead && written(target)) throw new AppError(409, "Your next session is already written");
  // What came before: the logged sessions, and when writing ahead also the one being studied now.
  const lessons = await loadLessons(s, course), topics = new Map(studiedSoFar(lessons, progress, answers).map((l) => [l.title, l.topics]));
  const before = new Set(all.slice(0, all.indexOf(target)).map((x: Json) => x.session));
  const past = course.phases.flatMap((p: Json) => p.plan).filter((e: Json) => before.has(e.id) && (Object.hasOwn(progress.sessions, e.id) || ahead)).slice(-40)
    .map((e: Json) => ({ title: e.title, kind: e.kind, topics: (topics.get(e.title) ?? []).slice(0, 6) }));
  const { phase, k, session } = target;
  return { course, phase, k, session, checkpoint: k === phase.sessions, past, gaps: openGaps(progress).map((g) => g.topic), profile: await profile(s) };
}

const STEPS = ["Writing the session", "Checking its facts and answers", "Correcting what the check found"];
/** A session logged within config.writeAhead.activeDays, by this computer's calendar. */
export function studiedLately(progress: Json, now = new Date()): boolean {
  const since = new Date(now);
  since.setDate(since.getDate() - config.writeAhead.activeDays);
  const from = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, "0")}-${String(since.getDate()).padStart(2, "0")}`;
  return Object.values(progress.sessions ?? {}).some((x: any) => typeof x?.date === "string" && x.date >= from);
}

type Job = { session: string; step: number; stop: AbortController; ahead: boolean };

export type LessonDesk = ReturnType<typeof createLessonDesk>;
/** prepareAhead: whether the learner wants the next lesson written while they study (Settings). */
export function createLessonDesk(ai: Ai, prepareAhead: () => Promise<boolean> = async () => false) {
  const jobs = new Map<string, Job>(), errors = new Map<string, string>();

  async function work(s: Space, b: Brief, job: Job) {
    // The session id comes from the course file; loadCourse checks it, and every path is contained here once more.
    const draftFile = inside(writtenDir(s), `drafts/${b.session}.json`, [".json"]);
    const d: Json = (await readJson(draftFile).catch(() => null)) ?? {};
    d.lesson ??= await write(ai, b, job.stop.signal);
    await saveJson(draftFile, d);
    job.step = 1;
    d.check ??= await check(ai, b, d.lesson, job.stop.signal);
    await saveJson(draftFile, d);
    if (d.check.issues.length) { job.step = 2; d.lesson = await correct(ai, b, d.lesson, d.check.issues, job.stop.signal); }
    const { markdown, entry } = assemble(b, d.lesson, d.check.reading);
    const lessonFile = inside(writtenDir(s), entry.lesson, [".md"]);
    await mkdir(path.dirname(lessonFile), { recursive: true });
    await writeFile(lessonFile, markdown);
    await locked(async () => { const w = await loadWritten(s); w.sessions[b.session] = entry; await saveWritten(s, w); });
    await rm(draftFile, { force: true });
  }

  return {
    status(s: Space): Json {
      const job = jobs.get(s.id);
      return { running: job ? { session: job.session, ahead: job.ahead, steps: STEPS.map((label, i) => ({ label, state: i < job.step ? "done" : i === job.step ? "current" : "pending" })) } : null, error: errors.get(s.id) ?? null };
    },
    async start(s: Space, ahead = false): Promise<Json> {
      if (jobs.has(s.id)) {
        if (ahead) return this.status(s);
        throw new AppError(409, "Your next session is already being written");
      }
      const job: Job = { session: "", step: 0, stop: new AbortController(), ahead };
      jobs.set(s.id, job);
      if (!ahead) errors.delete(s.id);
      let b: Brief | null;
      try {
        if (!(await ai.status()).ready) throw new AppError(409, "Connect an AI in Settings first");
        b = await brief(s, ahead);
      } catch (err) { jobs.delete(s.id); throw err; }
      if (!b) { jobs.delete(s.id); return this.status(s); }
      job.session = b.session;
      void work(s, b, job).then(() => { errors.delete(s.id); }, (err) => {
        if (err instanceof AiError && err.kind === "stopped") return;
        if (!(err instanceof AiError)) console.error(err);
        errors.set(s.id, err instanceof AiError ? err.message : "something went wrong in the app; the log has the details");
      }).finally(() => { jobs.delete(s.id); if (!ahead) void this.ahead(s); }); // ahead() never rejects
      return this.status(s);
    },
    /** Writes the session after the open one, when the learner wants that. Quietly does nothing otherwise. */
    async ahead(s: Space): Promise<void> {
      try {
        if (jobs.has(s.id) || errors.has(s.id) || !(await prepareAhead()) || !studiedLately(await loadProgress(s))) return;
        await this.start(s, true);
      } catch (err) {
        if (!(err instanceof AppError && err.status === 409)) console.error("Writing ahead failed:", err); // a broken settings or progress file must not stop the app
      }
    },
    stop(s: Space) { jobs.get(s.id)?.stop.abort(); return {}; },
  };
}
