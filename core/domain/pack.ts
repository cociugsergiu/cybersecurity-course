// A course pack is everything that makes one course different from another: subject, audience, the names of its session
// kinds and ranks, its look. This file fills in whatever a pack leaves out, so the rest of the app never has to ask.
import type { Json } from "../types.ts";
import { str, strs } from "../validate.ts";
import { cleanTheme, STYLES } from "./theme.ts";

// The ids understand, build and break are fixed: progress files and the review rules depend on them. Their names are not.
export const KIND_IDS = ["understand", "build", "break"] as const;
const KINDS: Record<string, { name: string; short: string; what: string }> = {
  understand: { name: "Understand", short: "Understand", what: "Read the lesson, answer its exercises, then explain it back." },
  build: { name: "Build", short: "Build", what: "Make something to a specification yourself. Hints come in small steps." },
  break: { name: "Test and review", short: "Test", what: "Put the skill to the test, review how it went, then take a closing quiz." },
};
const RANKS = ["Newcomer", "Apprentice", "Explorer", "Regular", "Practitioner", "Specialist", "Expert", "Master"];

const line = (v: unknown, max: number, otherwise: string) => str(typeof v === "string" ? v.replace(/\s+/g, " ") : v, max) ?? otherwise;

// The longest texts a course may have. The planner checks against the same list, so nothing it accepts is dropped here.
export const MAX = { title: 120, subject: 80, audience: 250, examplesFrom: 250, portfolioNote: 400, kindName: 40, kindShort: 20, kindWhat: 300, rule: 400 };

export function withDefaults(course: Json): Json {
  const theme = cleanTheme(course.theme), style = STYLES[theme.style];
  const subject = line(course.subject, MAX.subject, "this subject");
  return {
    ...course,
    subject, theme,
    audience: line(course.audience, MAX.audience, "self-learners"),
    examplesFrom: line(course.examplesFrom, MAX.examplesFrom, "everyday life"),
    /** Whether exercises may use code and a terminal. */
    technical: course.technical === true,
    /** The language spoken answers are in, as a BCP 47 tag (es-ES, de). Set for courses where speaking is practised. */
    speech: typeof course.speech?.lang === "string" && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(course.speech.lang) ? { lang: course.speech.lang } : null,
    ranks: strs(course.ranks, 2, 30, 40) ?? RANKS,
    kinds: Object.fromEntries(KIND_IDS.map((k) => [k, {
      name: line(course.kinds?.[k]?.name, MAX.kindName, KINDS[k].name), short: line(course.kinds?.[k]?.short, MAX.kindShort, KINDS[k].short), what: line(course.kinds?.[k]?.what, MAX.kindWhat, KINDS[k].what),
    }])),
    labels: { find: line(course.labels?.find, 24, style.find), finds: line(course.labels?.finds, 24, style.finds) },
    rules: strs(course.rules, 1, 6, MAX.rule) ?? [],
    portfolioNote: line(course.portfolioNote, MAX.portfolioNote, "Nothing yet. Work you finish in this course is listed here."),
  };
}
