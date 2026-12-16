// A course pack is everything that makes one course different from another: subject, audience, the names of its session
// kinds and ranks, the lines of its subject in the background. This file fills in whatever a pack leaves out, so the rest of the app never has to ask.
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import type { Course, Json } from "../types.ts";
import { str, strs } from "../validate.ts";

// The ids understand, build and break are fixed: progress files and the review rules depend on them. Their names are not.
const KIND_IDS = ["understand", "build", "break"] as const;
const KINDS: Record<string, { name: string; short: string; what: string }> = {
  understand: { name: "Understand", short: "Understand", what: "Read the lesson, answer its exercises, then explain it back." },
  build: { name: "Build", short: "Build", what: "Make something to a specification yourself. Hints come in small steps." },
  break: { name: "Test and review", short: "Test", what: "Put the skill to the test, review how it went, then take a closing quiz." },
};
const RANKS = ["Newcomer", "Apprentice", "Explorer", "Regular", "Practitioner", "Specialist", "Expert", "Master"];

const line = (v: unknown, max: number, otherwise: string) => str(typeof v === "string" ? v.replace(/\s+/g, " ") : v, max) ?? otherwise;

// The longest texts a course may have. The planner checks against the same list, so nothing it accepts is dropped here.
export const MAX = { title: 120, subject: 80, audience: 250, examplesFrom: 250, portfolioNote: 400, kindName: 40, kindShort: 20, kindWhat: 300, rule: 400 };

export function withDefaults(raw: Json): Course {
  const { theme, ...course } = raw;
  const subject = line(course.subject, MAX.subject, "this subject");
  return {
    ...course,
    subject,
    // Older packs kept these lines in a "theme" with a style and a hue. Every course now has the one look, so the rest of
    // that field is ignored; its lines still belong to the course and keep filling its background.
    texture: (Array.isArray(course.texture) ? course.texture : Array.isArray(theme?.texture) ? theme.texture : [])
      .filter((t: unknown) => strs([t], 1, 1, 60)).slice(0, 60),
    audience: line(course.audience, MAX.audience, "self-learners"),
    examplesFrom: line(course.examplesFrom, MAX.examplesFrom, "everyday life"),
    /** Whether exercises may use code and a terminal. */
    technical: course.technical === true,
    /** The language the course is written in, as a BCP 47 tag (en, de-DE); the page says so to screen readers. */
    lang: typeof course.lang === "string" && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(course.lang) ? course.lang : "en",
    /** The language spoken answers are in, as a BCP 47 tag (es-ES, de). Set for courses where speaking is practised. */
    speech: typeof course.speech?.lang === "string" && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(course.speech.lang) ? { lang: course.speech.lang } : null,
    ranks: strs(course.ranks, 2, 30, 40) ?? RANKS,
    kinds: Object.fromEntries(KIND_IDS.map((k) => [k, {
      name: line(course.kinds?.[k]?.name, MAX.kindName, KINDS[k].name), short: line(course.kinds?.[k]?.short, MAX.kindShort, KINDS[k].short), what: line(course.kinds?.[k]?.what, MAX.kindWhat, KINDS[k].what),
    }])),
    labels: { find: line(course.labels?.find, 24, "flag"), finds: line(course.labels?.finds, 24, "flags") },
    rules: strs(course.rules, 1, 6, MAX.rule) ?? [],
    portfolioNote: line(course.portfolioNote, MAX.portfolioNote, "Nothing yet. Work you finish in this course is listed here."),
  } as Course; // the phases and plan are checked by checkPlan, which every loader runs next
}

// A course file decides folder and file names (phase ids, lesson paths) and how much work is laid out (sessions), so its
// structure is checked before anything uses it: when a course is loaded and when one is imported.
const PHASE_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
/** A plain relative path to a Markdown file: no "..", no absolute path, no backslash, no part starting with a dot. */
export const LESSON_PATH = /^([a-z0-9][a-z0-9._-]{0,80}\/){0,6}[a-z0-9][a-z0-9._-]{0,120}\.md$/i;

/** Throws an AppError naming the first problem in the course's phases and plan. Returns the course for chaining. */
export function checkPlan<T extends Json>(course: T): T {
  const bad = (m: string): never => { throw new AppError(400, `The course plan is not valid: ${m}`); };
  if (!Array.isArray(course?.phases) || !course.phases.length || course.phases.length > 100) bad("it needs a list of phases");
  const ids = new Set<string>();
  let total = 0;
  for (const p of course.phases) {
    if (!p || typeof p !== "object" || typeof p.id !== "string" || !PHASE_ID.test(p.id)) bad(`phase id ${JSON.stringify(String(p?.id)).slice(0, 50)} is not allowed`);
    if (ids.has(p.id)) bad(`phase id ${p.id} is used twice`);
    ids.add(p.id);
    if (!Number.isInteger(p.sessions) || p.sessions < 1 || p.sessions > config.planner.maxSessions) bad(`phase ${p.id} must have 1 to ${config.planner.maxSessions} sessions`);
    if ((total += p.sessions) > config.planner.maxSessions) bad(`a course has at most ${config.planner.maxSessions} sessions`);
    if (p.plan === undefined) continue;
    if (!Array.isArray(p.plan) || p.plan.length > p.sessions) bad(`the plan of phase ${p.id} does not fit its sessions`);
    for (const e of p.plan) {
      const k = typeof e?.id === "string" && e.id.startsWith(p.id + "-s") ? e.id.slice(p.id.length + 2) : "";
      if (!/^[1-9]\d{0,3}$/.test(k) || Number(k) > p.sessions) bad(`session ${JSON.stringify(String(e?.id)).slice(0, 50)} is not a session of phase ${p.id}`);
      // Only sessions the app wrote itself (written.json, laid over the plan in loadCourse) are read from the learner's folder.
      if (Object.hasOwn(e, "own")) bad(`session ${e.id} must not say where its lesson is kept`);
      if (e.lesson != null && (typeof e.lesson !== "string" || !LESSON_PATH.test(e.lesson))) bad(`the lesson of ${e.id} is not a plain path to a .md file`);
    }
  }
  return course;
}
