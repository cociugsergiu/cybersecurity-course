// Local tracker server. No dependencies: Node runs this TypeScript file directly.
//
// Security notes (you will review this file yourself in Phase 3):
// - listens on 127.0.0.1 only, so nothing else on the network can reach it
// - checks the Host header, which blocks DNS-rebinding attacks from web pages
// - state-changing requests must be JSON and same-origin, which blocks cross-site form posts
// - lessons are looked up by session id, never by a path from the browser
// - file writes are confined to three files in my/, and go through one queue so two requests never interleave
// - every value written to disk is validated first
// - exercise answers, rubrics and hints never leave the server unasked (see exercises.ts)

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AI_TYPES, assess, generateBonus, check, cleanAnswer, currentQuestion, emptyState, findClaude, finished, hintsOpen, loadLesson, publicView, status, type Exercise, type ExState } from "./exercises.ts";

const PORT = Number(process.env.PORT) || 4310;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "app", "public");
const COURSE_DIR = path.join(ROOT, "course");
const MY_DIR = path.join(ROOT, "my");
const PROGRESS_FILE = path.join(MY_DIR, "progress.json");
const ANSWERS_FILE = path.join(MY_DIR, "answers.json");
const BONUS_FILE = path.join(MY_DIR, "bonus.json"); // bonus labs: built from this learner's gaps, so they are private
const FLAGS_PER_LAB = 20;
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

type Json = Record<string, any>;

// The browser always gets the page code from disk, but this server keeps running the code it started with.
// Both fingerprints go out with the state, so the page can say "restart the tracker" after the server code changed.
async function codeHash(): Promise<string> {
  const files = await Promise.all(["server.ts", "exercises.ts"].map((f) => readFile(path.join(ROOT, "app", f), "utf8").catch(() => "")));
  return createHash("sha256").update(files.join("\0")).digest("hex").slice(0, 12);
}
const STARTED_WITH = await codeHash();

function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset); // calendar days, so clock changes do not shift the result
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const today = () => day(0);

// ---------- files ----------

const emptyProgress = (): Json => ({ version: 1, startDate: today(), plannedPace: 3, sessions: {}, tasks: {}, exercises: {}, gaps: [], portfolio: [], checkpointsPassed: [] });
const emptyAnswers = (): Json => ({ version: 1, exercises: {}, notes: {} });
const emptyBonus = (): Json => ({ version: 1, labs: [] });

async function loadJson(file: string, empty: () => Json): Promise<Json> {
  try {
    return { ...empty(), ...JSON.parse(await readFile(file, "utf8")) };
  } catch (err: any) {
    if (err instanceof SyntaxError) throw new HttpError(500, `my/${path.basename(file)} is not valid JSON. Fix it by hand or restore it from a backup.`);
    if (err.code !== "ENOENT") throw err;
    const fresh = empty(); // first run for a new learner
    await saveJson(file, fresh);
    return fresh;
  }
}

async function saveJson(file: string, data: Json): Promise<void> {
  await mkdir(MY_DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.${++writes}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + "\n");
  await rename(tmp, file); // atomic: a crash never leaves a half-written file
}

let writes = 0;

// Every read-change-write of the two files runs through this queue, one at a time.
// Without it, two requests that overlap each load the old file and the second save erases the first.
let queue: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const loadCourse = async (): Promise<Json> => JSON.parse(await readFile(path.join(COURSE_DIR, "course.json"), "utf8"));
const loadProgress = () => loadJson(PROGRESS_FILE, emptyProgress);
const loadAnswers = () => loadJson(ANSWERS_FILE, emptyAnswers);
const loadBonus = async (): Promise<Json> => {
  const b = await loadJson(BONUS_FILE, emptyBonus);
  if (!Array.isArray(b.labs)) b.labs = [];
  return b;
};

// ---------- course lookups ----------

function validSessionIds(course: Json): Set<string> {
  const ids = new Set<string>();
  for (const p of course.phases) for (let k = 1; k <= p.sessions; k++) ids.add(`${p.id}-s${k}`);
  return ids;
}

type LessonInfo = { session: string; title: string; kind: string; checkpoint: boolean; markdown: string; exercises: Exercise[] };

/** Every session that has a lesson file, with its exercises. */
async function loadLessons(course: Json): Promise<LessonInfo[]> {
  const out: LessonInfo[] = [];
  const seen = new Set<string>();
  for (const p of course.phases) for (const entry of p.plan ?? []) {
    if (!entry.lesson) continue;
    try {
      const lesson = await loadLesson(COURSE_DIR, entry.lesson);
      const repeat = lesson.exercises.find((e) => seen.has(e.id)); // ids key the saved answers, so they must be unique in the whole course
      if (repeat) throw new Error(`exercise id ${repeat.id} is already used in another lesson`);
      lesson.exercises.forEach((e) => seen.add(e.id));
      out.push({ session: entry.id, title: String(entry.title ?? ""), kind: String(entry.kind ?? ""), checkpoint: entry.id === `${p.id}-s${p.sessions}`, ...lesson });
    } catch (err: any) { console.error(`Skipping lesson for ${entry.id}: ${err.message}`); }
  }
  return out;
}

/** Bonus labs, shaped like lessons so the exercise actions treat both the same way. */
async function bonusLessons(): Promise<LessonInfo[]> {
  return (await loadBonus()).labs.filter((l: Json) => Array.isArray(l.exercises)).map((l: Json) => ({
    session: String(l.id), title: `Bonus lab: ${l.title}`, kind: "bonus", checkpoint: false, markdown: "", exercises: l.exercises,
  }));
}

/** Where the learner stands with bonus labs: how many the flags have unlocked, and each lab's progress. */
function bonusSummary(bonus: Json, progress: Json, answers: Json) {
  const flags = Number(progress.flagsFound) || 0;
  return {
    perLab: FLAGS_PER_LAB, unlocked: Math.floor(flags / FLAGS_PER_LAB), generating,
    labs: bonus.labs.map((l: Json) => {
      const done = l.exercises.filter((e: Exercise) => finished(status(e, stateOf(answers, e.id)))).length;
      return { id: l.id, n: l.n, title: l.title, minutes: l.minutes, total: l.exercises.length, done };
    }),
  };
}
let generating = false;

const stateOf = (answers: Json, id: string): ExState => ({ ...emptyState(), ...(answers.exercises[id] ?? {}) });

/**
 * An Understand session is complete once every exercise in its lesson is finished.
 * Build, Break and checkpoint sessions are closed by the mentor, who reviews work the app cannot see.
 */
function completeFinishedSessions(course: Json, lessons: LessonInfo[], progress: Json, answers: Json): boolean {
  let changed = false;
  for (const l of lessons) {
    if (l.kind !== "understand" || l.checkpoint || !l.exercises.length) continue;
    if (Object.hasOwn(progress.sessions, l.session) || (progress.reopened ?? []).includes(l.session)) continue;
    if (l.exercises.every((e) => finished(status(e, stateOf(answers, e.id))))) {
      progress.sessions[l.session] = { date: today(), hours: Number(course.sessionHours) || 2.5, notes: "Completed when every exercise was finished. Adjust the hours if they differ.", auto: true };
      changed = true;
    }
  }
  return changed;
}

// Spaced review: a gap comes back after 3 days, then 7, 21 and 60. Four correct reviews in a row close it.
const REVIEW_STEPS = [3, 7, 21, 60];
const restartReview = (gap: Json) => Object.assign(gap, { streak: 0, reviewDue: day(REVIEW_STEPS[0]), resolved: null });

function noteGap(progress: Json, ex: Exercise, topic: string, notes: string, confident: boolean) {
  const id = "g-" + ex.id;
  const existing = progress.gaps.find((g: Json) => g.id === id);
  if (existing) {
    const due = existing.resolved ? "" : existing.reviewDue; // an open gap keeps an earlier due date
    restartReview(existing);
    if (due && due < existing.reviewDue) existing.reviewDue = due;
    Object.assign(existing, { notes: notes || existing.notes, priority: Boolean(existing.priority || confident) });
    return;
  }
  progress.gaps.push(restartReview({ id, topic: ex.topic || topic || ex.title || "Exercise " + ex.id, notes, noted: today(), source: ex.id, priority: confident }));
}

// ---------- request helpers ----------

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function text(v: unknown, max: number, name: string): string {
  if (typeof v !== "string" || v.length > max) throw new HttpError(400, `${name} must be text of at most ${max} characters`);
  return v.trim();
}
function num(v: unknown, min: number, max: number, name: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new HttpError(400, `${name} must be a number from ${min} to ${max}`);
  return v;
}

function realDate(v: unknown): string {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  if (!m || !d || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) throw new HttpError(400, "date must be a real date, written YYYY-MM-DD");
  return m[0];
}

async function readBody(req: IncomingMessage): Promise<Json> {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) throw new HttpError(415, "Send JSON");
  const origin = req.headers.origin;
  if (origin && !ALLOWED_HOSTS.has(origin.replace(/^http:\/\//, ""))) throw new HttpError(403, "Cross-site request refused");
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new HttpError(413, "Request too large");
    chunks.push(chunk);
  }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new HttpError(400, "Body is not valid JSON"); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Body must be a JSON object");
  return body as Json;
}

// ---------- simple actions: change progress.json and return it ----------

const actions: Record<string, (body: Json, progress: Json, course: Json) => void> = {
  task(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new HttpError(400, "Unknown session");
    const index = num(body.index, 0, 49, "index");
    if (!Number.isInteger(index) || typeof body.done !== "boolean") throw new HttpError(400, "Bad task");
    const list: boolean[] = progress.tasks[session] ?? [];
    while (list.length <= index) list.push(false);
    list[index] = body.done;
    progress.tasks[session] = list;
  },
  session(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new HttpError(400, "Unknown session");
    const entry: Json = {
      date: body.date == null || body.date === "" ? today() : realDate(body.date),
      hours: num(body.hours, 0.25, 24, "hours"),
      notes: text(body.notes ?? "", 2000, "notes"),
    };
    if (body.quizTotal != null && body.quizTotal !== 0) {
      const total = num(body.quizTotal, 1, 200, "quiz total");
      entry.quiz = { score: num(body.quizScore, 0, total, "quiz score"), total };
    }
    progress.sessions[session] = entry;
    progress.reopened = (progress.reopened ?? []).filter((id: string) => id !== session);
  },
  hours(body, progress) {
    const session = text(body.session, 20, "session");
    if (!Object.hasOwn(progress.sessions, session)) throw new HttpError(404, "That session is not logged yet");
    const entry = progress.sessions[session];
    entry.hours = num(body.hours, 0.25, 24, "hours");
    delete entry.auto;
  },
  reopen(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new HttpError(400, "Unknown session");
    delete progress.sessions[session];
    // Remembered so that finished exercises do not log the session again a moment later.
    progress.reopened = [...new Set([...(progress.reopened ?? []), session])];
  },
  // A hidden flag found on the Today screen. Decoration only; it counts nothing but itself.
  flagFound(_body, progress) {
    progress.flagsFound = Math.min(9999, (Number(progress.flagsFound) || 0) + 1);
  },
  pace(body, progress) {
    progress.plannedPace = num(body.pace, 0.5, 14, "pace");
  },
  gapAdd(body, progress) {
    const topic = text(body.topic, 200, "topic");
    if (!topic) throw new HttpError(400, "Give the gap a topic");
    progress.gaps.push(restartReview({ id: "g" + Date.now().toString(36) + (++writes).toString(36), topic, notes: text(body.notes ?? "", 2000, "notes"), noted: today(), source: "self" }));
  },
  gapResolve(body, progress) {
    const gap = progress.gaps.find((g: Json) => g.id === body.id);
    if (!gap) throw new HttpError(404, "No such gap");
    if (body.resolved === false) restartReview(gap); else gap.resolved = today();
  },
};

// ---------- exercise actions: return their own payload ----------

async function findExercise(id: unknown) {
  const course = await loadCourse();
  const lessons = await loadLessons(course);
  for (const lesson of [...lessons, ...(await bonusLessons())]) {
    const ex = lesson.exercises.find((e) => e.id === id);
    if (ex) return { course, lessons, lesson, ex };
  }
  throw new HttpError(404, "Unknown exercise");
}

const MAX_WRITTEN_MISSES = 3; // after this many assessed misses the solution is shown, so nobody is stuck arguing with a grader

const exerciseActions: Record<string, (body: Json) => Promise<Json>> = {
  // Submit an answer (or, for a predict exercise, lock in the prediction first).
  async answer(body) {
    const { course, lessons, lesson, ex } = await findExercise(body.exercise);
    const read = async () => { const answers = await loadAnswers(); return { answers, st: stateOf(answers, ex.id) }; };
    const mustBeOpen = (st: ExState) => { if (finished(status(ex, st))) throw new HttpError(409, "This exercise is already finished"); };

    if (ex.type === "predict") {
      const locking = await locked(async () => {
        const { answers, st } = await read();
        mustBeOpen(st);
        if (st.prediction != null) return null;
        st.prediction = text(body.prediction, 3000, "prediction");
        if (!st.prediction) throw new HttpError(400, "Write your prediction first");
        answers.exercises[ex.id] = st;
        await saveJson(ANSWERS_FILE, answers);
        return { exercise: publicView(ex, st) };
      });
      if (locking) return locking;
    }

    let answer: any;
    try { answer = cleanAnswer(ex, body.answer); } catch (err: any) { throw new HttpError(400, err.message); }
    const needsConfidence = !["flag", "output"].includes(ex.type);
    const confidence = needsConfidence ? body.confidence : undefined;
    if (needsConfidence && !["low", "medium", "high"].includes(confidence)) throw new HttpError(400, "Say how sure you are before sending");
    const sure = confidence === "high";
    const rubric: string[] = ex.rubric ?? [];

    // The files are loaded fresh inside the queue, after any slow assessment, so nothing saved meanwhile is lost.
    const record = (seen: number | null, judge: (st: ExState, progress: Json) => Json) => locked(async () => {
      const [progress, { answers, st }] = await Promise.all([loadProgress(), read()]);
      mustBeOpen(st);
      if (seen != null && st.attempts.length !== seen) throw new HttpError(409, "This exercise changed while your answer was being assessed. Send it again.");
      if (st.attempts.at(-1)?.verdict === "pending") st.attempts.pop(); // a resend replaces an unassessed answer
      const first = st.attempts.length === 0;
      const attempt: Json = { at: new Date().toISOString(), question: currentQuestion(ex, st), answer, confidence, ...judge(st, progress) };
      if (attempt.verdict === "correct" && first && confidence === "low") noteGap(progress, ex, "", "Right first time, but you said you were guessing. It comes back for review to make sure it was not luck.", false);
      st.attempts.push(attempt);
      st.draft = "";
      answers.exercises[ex.id] = st;
      completeFinishedSessions(course, lessons, progress, answers);
      await saveJson(ANSWERS_FILE, answers);
      await saveJson(PROGRESS_FILE, progress);
      return { exercise: publicView(ex, st), progress };
    });

    if (!AI_TYPES.has(ex.type)) {
      return record(null, (st, progress) => {
        const result = check(ex, answer);
        if (result.verdict === "incorrect") {
          const secondMiss = st.attempts.length >= 1;
          const recall = !["output", "flag"].includes(ex.type); // a paste or a flag is found by doing the work, never handed over
          if (recall && secondMiss) st.revealed = true; // show the solution; the gap brings the topic back later
          if (recall && (secondMiss || sure)) noteGap(progress, ex, "", secondMiss ? "Missed twice in an exercise." : "You were certain, and it was wrong.", sure);
        }
        return result;
      });
    }

    // Written answers: assess first (slow, outside the queue), then record.
    const { st: before } = await read();
    mustBeOpen(before);
    const had = new Set(before.covered ?? []);
    const remaining = rubric.map((_r, i) => i).filter((i) => !had.has(i)); // only what the learner has not shown yet
    const { result, reason } = await assess({
      lesson: lesson.title, question: currentQuestion(ex, before), original: ex.type === "predict" ? ex.question : ex.prompt,
      rubric: remaining.map((i) => rubric[i]),
      context: [ex.context, ex.type === "predict" ? `The real result shown to the learner after predicting: ${ex.reveal}` : ""].filter(Boolean).join(" "),
      answer, prediction: ex.type === "predict" ? before.prediction : undefined,
    });
    return record(before.attempts.length, (st, progress) => {
      if (!result) return { verdict: "pending", feedback: `Saved. It could not be assessed here (${reason}). Ask your mentor in chat to check your answers.` };
      const now = result.covered.map((i) => remaining[i]).filter((i) => i !== undefined);
      st.covered = [...new Set([...(st.covered ?? []), ...now])].sort((a, b) => a - b);
      const complete = result.verdict === "correct" || (rubric.length > 0 && st.covered.length === rubric.length);
      if (complete) return { verdict: "correct", feedback: result.feedback, covered: now };
      const misses = st.attempts.filter((a) => a.verdict === "partly" || a.verdict === "incorrect").length + 1;
      if (result.verdict === "incorrect" || sure || misses >= 2) noteGap(progress, ex, result.gapTopic, result.feedback, sure);
      if (misses >= MAX_WRITTEN_MISSES) {
        st.revealed = true;
        noteGap(progress, ex, result.gapTopic, result.feedback, sure);
        return { ...result, followUp: "", covered: now };
      }
      return { ...result, covered: now };
    });
  },

  hint(body) {
    return locked(async () => {
      const { ex } = await findExercise(body.exercise);
      const answers = await loadAnswers();
      const st = stateOf(answers, ex.id);
      if (!hintsOpen(ex, st)) throw new HttpError(409, "Lock in your prediction first");
      st.hints = Math.min((ex.hints ?? []).length, st.hints + 1);
      answers.exercises[ex.id] = st;
      await saveJson(ANSWERS_FILE, answers);
      return { exercise: publicView(ex, st) };
    });
  },

  draft(body) {
    return locked(async () => {
      const { ex } = await findExercise(body.exercise);
      const answers = await loadAnswers();
      const st = stateOf(answers, ex.id);
      st.draft = text(body.text, 6000, "draft");
      answers.exercises[ex.id] = st;
      await saveJson(ANSWERS_FILE, answers);
      return { ok: true };
    });
  },

  note(body) {
    return locked(async () => {
      const course = await loadCourse();
      const session = text(body.session, 20, "session");
      const section = text(body.section, 80, "section");
      if (!validSessionIds(course).has(session) || !/^[a-z0-9-]+$/.test(section)) throw new HttpError(400, "Unknown section");
      const answers = await loadAnswers();
      const key = `${session}#${section}`;
      const value = text(body.text, 10000, "note");
      if (value) answers.notes[key] = value; else delete answers.notes[key];
      await saveJson(ANSWERS_FILE, answers);
      return { ok: true };
    });
  },

  // Build the next bonus lab, once the flags have unlocked it. Takes a minute or two: Claude Code writes it.
  async bonusCreate() {
    if (generating) throw new HttpError(409, "A bonus lab is already being built. Give it a moment.");
    const [progress, answers, bonus] = await Promise.all([loadProgress(), loadAnswers(), loadBonus()]);
    const n = bonus.labs.length + 1;
    if (Math.floor((Number(progress.flagsFound) || 0) / FLAGS_PER_LAB) < n) throw new HttpError(409, `Bonus lab ${n} unlocks at ${n * FLAGS_PER_LAB} flags`);
    const course = await loadCourse();
    const lessons = await loadLessons(course);
    // What has been studied: finished sessions, with the topics their exercises tested.
    const studied = lessons.filter((l) => Object.hasOwn(progress.sessions, l.session) || l.exercises.some((e) => stateOf(answers, e.id).attempts.length))
      .map((l) => ({ title: l.title, topics: l.exercises.map((e) => String(e.topic ?? e.title ?? "")).filter(Boolean).slice(0, 12) }));
    if (!studied.length) throw new HttpError(409, "Finish your first lesson, then the bonus lab has something to build on.");
    const gaps = progress.gaps.filter((g: Json) => !g.resolved)
      .sort((a: Json, b: Json) => Number(Boolean(b.priority)) - Number(Boolean(a.priority)) || String(a.reviewDue).localeCompare(String(b.reviewDue)))
      .slice(0, 8).map((g: Json) => ({ topic: String(g.topic).slice(0, 200), learner: g.source === "self" }));
    generating = true;
    try {
      const { lab, reason } = await generateBonus({ n, studied, gaps, previous: bonus.labs.map((l: Json) => String(l.title)) });
      if (!lab) throw new HttpError(503, `The lab could not be built (${reason}). Try again, or ask your mentor in chat to write it.`);
      return await locked(async () => {
        const fresh = await loadBonus();
        if (fresh.labs.length + 1 !== n) throw new HttpError(409, "Another bonus lab was added meanwhile");
        const id = `bonus-${n}`;
        fresh.labs.push({ id, n, created: today(), ...lab });
        await saveJson(BONUS_FILE, fresh);
        return { id };
      });
    } finally { generating = false; }
  },

  // Review card for a knowledge gap: explain it and be assessed, or compare with the reference and grade yourself.
  async review(body) {
    const dueGap = (progress: Json) => {
      const gap = progress.gaps.find((g: Json) => g.id === body.gap && !g.resolved);
      if (!gap) throw new HttpError(404, "No such open gap");
      if (gap.reviewDue && gap.reviewDue > today()) throw new HttpError(409, `This gap is not due for review until ${gap.reviewDue}`);
      return gap;
    };
    const gap = dueGap(await loadProgress());
    const lessons = [...(await loadLessons(await loadCourse())), ...(await bonusLessons())];
    const ex = lessons.flatMap((l) => l.exercises).find((e) => e.id === gap.source);
    const exDone = ex ? finished(status(ex, stateOf(await loadAnswers(), ex.id))) : false;
    const written = ex && AI_TYPES.has(ex.type);

    if (body.reveal === true) {
      // The reference to grade yourself against. An exercise still in progress keeps its solution to itself.
      if (ex && !exDone) return { reference: { points: [], explanation: "The exercise this came from is still open in its lesson. Finish it there first; its solution is the reference." } };
      return { reference: { points: written ? ex!.rubric ?? [] : [], explanation: ex ? ex.explanation ?? "" : gap.notes ?? "" } };
    }

    let verdict: string, feedback = "";
    if (body.self === "good" || body.self === "again") {
      verdict = body.self === "good" ? "correct" : "incorrect";
    } else {
      const answer = text(body.answer, 6000, "answer");
      if (!answer) throw new HttpError(400, "Write your explanation first");
      const { result, reason } = await assess({
        lesson: "Review of an earlier knowledge gap",
        question: ex ? `Explain in your own words: ${gap.topic}` : "Explain in your own words the topic named below.",
        learnerTopic: ex ? undefined : String(gap.topic), // a gap the learner added is the learner's own text
        rubric: written && ex!.rubric?.length ? ex!.rubric : ["Shows a correct understanding of the topic, in substance"],
        context: ex ? [`The gap was found in this exercise: ${ex.type === "predict" ? ex.question : ex.prompt}`, ex.explanation, ex.context].filter(Boolean).join(" ") : "",
        answer,
      });
      if (!result) return { unavailable: true, reason };
      verdict = result.verdict;
      feedback = [result.feedback, result.reteach].filter(Boolean).join(" ");
    }
    return locked(async () => {
      const progress = await loadProgress();
      const fresh = dueGap(progress); // checked again: a double click must not count as two reviews
      if (verdict === "correct") {
        fresh.streak = (fresh.streak ?? 0) + 1;
        if (fresh.streak >= REVIEW_STEPS.length) fresh.resolved = today();
        else fresh.reviewDue = day(REVIEW_STEPS[fresh.streak]);
      } else {
        Object.assign(fresh, { streak: 0, reviewDue: day(1) });
      }
      await saveJson(PROGRESS_FILE, progress);
      return { verdict, feedback, progress, resolved: Boolean(fresh.resolved), nextReview: fresh.reviewDue };
    });
  },
};

// ---------- http ----------

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
};

function send(res: ServerResponse, statusCode: number, body: string | Buffer, type = "application/json; charset=utf-8") {
  res.writeHead(statusCode, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    "Referrer-Policy": "no-referrer",
  });
  res.end(body);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (!ALLOWED_HOSTS.has(req.headers.host ?? "")) throw new HttpError(403, "Unexpected Host header");
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const route = url.pathname;

  if (req.method === "GET" && route === "/api/state") {
    const course = await loadCourse();
    const lessons = await loadLessons(course);
    const { progress, answers, bonus } = await locked(async () => {
      const [progress, answers, bonus] = await Promise.all([loadProgress(), loadAnswers(), loadBonus()]);
      if (completeFinishedSessions(course, lessons, progress, answers)) await saveJson(PROGRESS_FILE, progress);
      return { progress, answers, bonus };
    });
    const lessonExercises = lessons.flatMap((l) => l.exercises.map((e) => {
      const st = stateOf(answers, e.id);
      return { session: l.session, id: e.id, title: e.title ?? "Exercise", type: e.type, status: status(e, st), attempts: st.attempts.length, hints: st.hints };
    }));
    return send(res, 200, JSON.stringify({ course, progress, today: today(), lessonExercises, bonus: bonusSummary(bonus, progress, answers), assessor: Boolean(await findClaude()), serverCode: STARTED_WITH, diskCode: await codeHash() }));
  }

  if (req.method === "GET" && route === "/api/lesson") {
    // The browser names a session; the file path comes from course.json, never from the request.
    const course = await loadCourse();
    const lesson = (await loadLessons(course)).find((l) => l.session === url.searchParams.get("session"));
    if (!lesson) throw new HttpError(404, "This session has no lesson yet");
    const answers = await loadAnswers();
    const notes = Object.fromEntries(Object.entries(answers.notes).filter(([k]) => k.startsWith(lesson.session + "#")).map(([k, v]) => [k.split("#")[1], v]));
    return send(res, 200, JSON.stringify({ session: lesson.session, markdown: lesson.markdown, exercises: lesson.exercises.map((e) => publicView(e, stateOf(answers, e.id))), notes }));
  }

  if (req.method === "GET" && route === "/api/bonus") {
    const lab = (await loadBonus()).labs.find((l: Json) => l.id === url.searchParams.get("id"));
    if (!lab) throw new HttpError(404, "No such bonus lab");
    const answers = await loadAnswers();
    const exercises = lab.exercises.map((e: Exercise) => publicView(e, stateOf(answers, e.id)));
    const complete = exercises.every((e: Json) => finished(e.status));
    // The fun fact is the prize at the end: it stays on the server until every exercise is finished.
    return send(res, 200, JSON.stringify({ session: lab.id, n: lab.n, title: lab.title, story: lab.story, minutes: lab.minutes, exercises, complete,
      funFact: complete ? { title: lab.funFactTitle, text: lab.funFact } : null }));
  }

  if (req.method === "POST" && route.startsWith("/api/")) {
    const name = route.slice(5);
    const body = await readBody(req);
    if (Object.hasOwn(exerciseActions, name)) return send(res, 200, JSON.stringify(await exerciseActions[name](body)));
    if (!Object.hasOwn(actions, name)) throw new HttpError(404, "Unknown action");
    const course = await loadCourse();
    const progress = await locked(async () => {
      const progress = await loadProgress();
      actions[name](body, progress, course);
      await saveJson(PROGRESS_FILE, progress);
      return progress;
    });
    return send(res, 200, JSON.stringify({ progress }));
  }

  if (req.method === "GET") {
    const name = route === "/" ? "index.html" : route.slice(1);
    if (!/^[a-z0-9.-]+$/i.test(name)) throw new HttpError(404, "Not found");
    if (name.endsWith(".js")) {
      // The browser cannot run TypeScript, so each script is its .ts file with the types stripped on the way out.
      let source: string;
      try { source = await readFile(path.join(PUBLIC, name.slice(0, -3) + ".ts"), "utf8"); } catch { throw new HttpError(404, "Not found"); }
      return send(res, 200, stripTypeScriptTypes(source), TYPES[".js"]);
    }
    const type = TYPES[path.extname(name)];
    if (!type) throw new HttpError(404, "Not found");
    try { return send(res, 200, await readFile(path.join(PUBLIC, name)), type); }
    catch { throw new HttpError(404, "Not found"); }
  }

  throw new HttpError(405, "Method not allowed");
}

createServer((req, res) => {
  handle(req, res).catch((err) => {
    const statusCode = err instanceof HttpError ? err.status : 500;
    if (statusCode === 500) console.error(err);
    send(res, statusCode, JSON.stringify({ error: err instanceof HttpError ? err.message : "Server error; see the terminal" }));
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Course tracker running at http://localhost:${PORT}`);
});
