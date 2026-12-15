// What each agent of the planner is asked to do. Every stage is a separate request with fresh eyes: it sees only what is
// handed to it here. The learner's text and everything from the web is fenced off as data.
import type { Ai } from "../ai/engine.ts";
import { fence } from "../ai/fence.ts";
import { host } from "../ai/web.ts";
import { B, I, list, obj, oneOf, S } from "../ai/schema.ts";
import { config } from "../config.ts";
import { day } from "../domain/dates.ts";
import { cleanTheme, STYLES } from "../domain/theme.ts";
import type { Json } from "../types.ts";
import { str, strs } from "../validate.ts";
import { LIMITS, LOOK, PLAN, planProblem } from "./plan.ts";

type Call = { ai: Ai; about: Json; signal: AbortSignal };
const web = /^https?:\/\/[^\s<>"]+$/;
const SOURCE = list(obj({ title: S, url: S }));

const learner = (about: Json, wrap: (s: string) => string) => wrap([
  `Wants to learn: ${about.goal}`, `Why: ${about.reason}`, ...(about.level ? [`Knows already: ${about.level}`, `Wants to get to: ${about.target}`, `Likes to learn by: ${about.approach}`] : []),
  `About the learner: ${about.background || "(nothing more said)"}`, `Time: ${about.hours} hours a week`,
  ...(about.answers ?? []).map((a: Json) => `Asked "${a.question}", the learner said: ${a.answer || "(no answer)"}`),
].join("\n"));
// What a web-enabled step sees: the subject and how far, never who the learner is or why. Text the model reads on the web
// can steer it, so personal free text (background, reason, intake answers) stays in the steps that cannot search.
const subject = (about: Json, wrap: (s: string) => string) => wrap([
  `Wants to learn: ${about.goal}`, ...(about.level ? [`Knows already: ${about.level}`, `Wants to get to: ${about.target}`, `Likes to learn by: ${about.approach}`] : []), `Time: ${about.hours} hours a week`,
].join("\n"));
const today = () => `Today is ${day()}.`; // this computer's calendar date, not UTC's
const PRIVATE = "Search queries leave this computer: never put anything personal about the learner into one, only the subject itself.";

/** Keeps real web addresses. Where the engine reports the pages it saw, a source it never opened is dropped. */
function sources(raw: Json[], seen: string[]): Json[] {
  const hosts = new Set(seen.map(host));
  return raw.filter((s) => str(s.title, 300) && web.test(s.url) && s.url.length < 600 && (!seen.length || hosts.has(host(s.url)))).slice(0, 25).map(({ title, url }) => ({ title, url }));
}

// The study format every course in this app follows. The planner fills it in; it cannot change it.
const FORMAT = `How every course here works:
- A course is a list of phases; a phase is a number of study sessions. A session is a unit of content of a fixed length, not a date.
- There are three kinds of session. "understand": the learner reads a written lesson and answers exercises in it, ending with explaining it back. "build": the learner makes or practises something to a specification. "break": the learner puts the skill to a real test, looks hard at what went wrong, and writes or records what they learned. The kinds have fixed ids; give each a name that fits the subject (for a language "break" could be "Use it for real"; for piano "Perform").
- The last session of a phase is its checkpoint: a practical challenge over the whole phase, done without help.
- The app is text only. It cannot play or record sound or judge a picture. Work that happens away from the screen is fine: the learner does it, then describes, transcribes or self-checks the result in writing. Say so in the plan where it matters.`;

// ---------- 0. Is something important missing? ----------
export async function intake({ ai, about, signal }: Call): Promise<Json> {
  const { wrap, rule } = fence();
  const { data } = await ai.ask({
    purpose: "intake", signal,
    system: `You prepare a personal course for a self-learner. Before planning starts, decide whether anything important is missing from what they wrote.
Ask only what would change the plan: a starting level that cannot be guessed, a target or deadline that decides the content, equipment or access the subject depends on, a limit such as health or language. Do not ask about preferences you can decide yourself, and nothing they already said. No questions at all is a good answer.
At most ${config.planner.maxQuestions} questions, each one short sentence, with a short "why" that tells the learner what it changes.
The learner answers by picking cards. options: 3 to 5 answers that differ in what they would mean for the plan, together cover the likely cases, and read like something this learner would say, at most 70 characters each. several: true if more than one can apply. Do not add options such as "other" or "not sure"; the app adds both. Write in the language the learner wrote in.
${rule}`,
    prompt: learner(about, wrap), schema: obj({ questions: list(obj({ question: S, why: S, options: list(S), several: B })) }),
    check: (d) => (d.questions.every((q: Json) => strs(q.options, 2, 6, 160)) ? null : "every question needs 3 to 5 options of at most 70 characters"),
  });
  return data.questions.filter((q: Json) => str(q.question, 400)).slice(0, config.planner.maxQuestions);
}

// ---------- 1. The field today ----------
export async function research({ ai, about, signal }: Call): Promise<Json> {
  const { wrap, rule } = fence();
  const { data, seen } = await ai.ask({
    purpose: "research", web: true, signal,
    system: `You research a subject for a course planner, using web search. ${today()} Find out what someone with this goal needs to learn now, not some years ago.
Look for: official syllabuses, standards, frameworks or exam descriptions; what employers, teachers or practitioners ask for today; what changed in the last two years; the order in which good courses teach it; typical time to reach the goal; well-regarded free material; common reasons learners fail or stop; safety or legal rules of the field.
Prefer primary sources and recent pages. Report only what you found. Where sources disagree, say so.
findings: 10 to 25 short, specific points. sources: the pages the findings rest on.
${PRIVATE}
${rule}`,
    prompt: subject(about, wrap), schema: obj({ summary: S, findings: list(S), sources: SOURCE }),
    check: (d) => (d.findings.length < 3 ? "there are too few findings" : null),
  });
  return { summary: data.summary, findings: data.findings.slice(0, 40), sources: sources(data.sources, seen) };
}

// ---------- 2. The first plan ----------
const PLANNER = `You plan personal courses for self-learners, the way an experienced teacher of the subject would who also knows what the field asks for today.
${FORMAT}
What makes a good plan here:
- It starts where this learner is and uses what they already know. It ends at their goal, and each phase is needed for it.
- It covers everything the goal needs. Never leave out needed content to fit the available time: give the course more sessions instead, and let the milestones show what is reachable along the way.
- How far the learner wants to get decides the size. A short first taste is a small course, about 8 to 25 sessions in 3 or 4 phases, light and fun. Solid basics is about 25 to 80. Confident practice or a professional level takes what it takes. Do not make a hobby into a profession.
- Prerequisites come first. Early phases already give the learner something they can use.
- Every list item is concrete enough to write a lesson from. "build" and "break" items are things a person can really do alone, with ordinary means.
- The checkpoint says what the learner can do that proves the phase.
- The plan can be shared with other learners, so it must not contain anything personal about this one: no names, employer, health or family details. audience describes the kind of learner in a few words.
Fields: subject is the plain name of the field, lower case unless it is a proper name. examplesFrom is the world this kind of learner knows, from which examples are taken. technical is true only if the learner will work with program code or a terminal. sessionHours times sessionsPerWeek should match the weekly time given. categories group the phases by theme. portfolioNote is one sentence for an empty page that will list finished work. speechLang: only when speaking is a skill the course trains (a spoken language, interpreting, public speaking in a language), the BCP 47 tag of the language spoken (for example es-ES); otherwise leave it out. rules are safety, legal or honesty rules this subject really needs; often there are none.
${LIMITS}
Write all texts in the language the learner wrote in, unless they ask for another.`;

const found = (r: Json, wrap: (s: string) => string) => `What the research found:\n${wrap(`${r.summary}\n${r.findings.map((f: string) => `- ${f}`).join("\n")}`)}`;

export async function draft({ ai, about, signal }: Call, r: Json): Promise<Json> {
  const { wrap, rule } = fence("data");
  const { data } = await ai.ask({ purpose: "plan", signal, system: `${PLANNER}\n${today()}\n${rule}`, prompt: `${learner(about, wrap)}\n\n${found(r, wrap)}\n\nWrite the plan.`, schema: PLAN, check: planProblem });
  return data;
}

// ---------- 3. Reviews: two people who never see each other's notes ----------
export type Role = "field" | "teaching";
const ROLE: Record<Role, string> = {
  field: `You are a senior practitioner of the subject who also hires or examines people. Judge the plan against what the field asks for today. Search the web to check it: is anything outdated, missing, overrated, or simply wrong? Are named standards, exams, tools and rules current?
${PRIVATE}`,
  teaching: `You are an experienced teacher who designs courses for adults studying alone. Judge the plan as teaching: does it start at this learner's level and use what they know? Is anything used before it is taught? Are the session counts realistic for the content? Can each task be done alone, with ordinary means, in this text-only app? Does each checkpoint prove its phase? Does it serve the reason they gave? Will they stay motivated? Does the shareable plan give away anything personal?`,
};
/** The planner's answer to an earlier issue, as a reviewer sees it. The planner wrote it with the learner's own words in
 *  front of it, so the field reviewer, who searches the web, gets only whether the plan changed, never the free text. */
const answerFor = (role: Role, r: Json | undefined): string => {
  if (!r) return "gave no answer";
  if (role === "field") return r.changed ? "says the plan was changed for this" : "kept the plan as it was here";
  return String(r.answer ?? "");
};
const ISSUE = obj({ severity: oneOf("must", "should", "could"), where: S, problem: S, fix: S });
/** One problem a reviewer found in a plan, as ISSUE describes it. role: which reviewer raised it. */
export type PlanIssue = { severity: "must" | "should" | "could"; where: string; problem: string; fix: string; role?: Role };

export async function review({ ai, about, signal }: Call, role: Role, plan: Json, r: Json, before: { issues: PlanIssue[]; responses: Json[] } | null): Promise<Json> {
  const { wrap, rule } = fence("data");
  // The field reviewer searches the web, so it sees only the earlier issues its own side raised: the teaching reviewer's
  // were written from the learner's own words. The numbers stay those of the whole first round.
  const shown = (before?.issues ?? []).map((x, i) => ({ ...x, n: i + 1 })).filter((x) => role !== "field" || x.role === "field");
  const { data, seen } = await ai.ask({
    purpose: "review", web: role === "field", signal,
    system: `You review a course plan written by someone else. ${today()}
${ROLE[role]}
${FORMAT}
${before ? `This is the second review. An earlier round, by other reviewers, raised the numbered issues below and the planner answered them. Fill earlier only for the numbers shown to you. For every one, check in the plan itself whether it was really dealt with; do not take the planner's word. A well-argued decision to keep something can be fine. Then look at the whole plan with fresh eyes, also for problems the changes brought in.` : "earlier: leave this list empty."}
issues: only real problems, each with the exact place, what is wrong and a concrete fix. severity "must": the learner would fail, be misled or be unsafe. "should": clearly better if fixed. "could": a nice touch. Do not invent problems; an empty list is a good review. Do not ask for content to be cut to save time.
verdict: two or three sentences on the plan as a whole. sources: pages you used, if you searched.
Write in the language of the plan.
${rule}`,
    prompt: [(role === "field" ? subject : learner)(about, wrap), found(r, wrap), `The plan:\n${wrap(JSON.stringify(plan, null, 1))}`,
      before ? `Issues from the first round:\n${wrap(shown.map((x) => `${x.n}. [${x.severity}] ${x.where}: ${x.problem} Suggested: ${x.fix}\n   The planner: ${answerFor(role, before.responses.find((y) => y.issue === x.n))}`).join("\n") || "(none for you to check)")}` : ""].filter(Boolean).join("\n\n"),
    schema: obj({ verdict: S, issues: list(ISSUE), earlier: list(obj({ issue: I, solved: B, note: S })), sources: SOURCE }),
  });
  return { role, verdict: data.verdict, issues: data.issues.slice(0, 20), earlier: before ? data.earlier.filter((e: Json) => shown.some((x) => x.n === e.issue)) : [], sources: sources(data.sources, seen) };
}

// ---------- 4. Revisions ----------
export async function revise({ ai, about, signal }: Call, plan: Json, r: Json, issues: Json[]): Promise<Json> {
  const { wrap, rule } = fence("data");
  const { data } = await ai.ask({
    purpose: "plan", signal,
    system: `${PLANNER}\n${today()}
You wrote the plan below. Independent reviewers raised numbered issues. Think about each one on its merits: fix what is right, and keep your choice where the reviewer is wrong, with the reason. Return the complete plan, not only the changed parts, and leave the rest as it was.
responses: one per issue, with its number, changed true or false, and answer: one plain sentence for the learner saying what changed or why it stayed. Other reviewers read these answers, so they are about the plan only: never mention the learner personally (no name, work, health, family or reasons of their own).
${rule}`,
    prompt: `${learner(about, wrap)}\n\n${found(r, wrap)}\n\nThe plan:\n${wrap(JSON.stringify(plan, null, 1))}\n\nIssues:\n${wrap(issues.map((x, i) => `${i + 1}. [${x.severity}] ${x.where}: ${x.problem} Suggested: ${x.fix}`).join("\n"))}`,
    schema: obj({ plan: PLAN, responses: list(obj({ issue: I, changed: B, answer: S })) }), check: (d) => planProblem(d.plan),
  });
  return data;
}

/** The learner's own wishes, once they have seen the plan. */
export async function change({ ai, about, signal }: Call, plan: Json, r: Json, request: string): Promise<Json> {
  const { wrap, rule } = fence("data");
  const { data } = await ai.ask({
    purpose: "plan", signal,
    system: `${PLANNER}\n${today()}
The learner has read the plan below and asks for changes to the course. Make them, keeping the rest as it was. If a wish would work against their own goal, do what is possible and say so. answer: two or three sentences to the learner saying what you changed and what you did not.
${rule}`,
    prompt: `${learner(about, wrap)}\n\n${found(r, wrap)}\n\nThe plan:\n${wrap(JSON.stringify(plan, null, 1))}\n\nWhat the learner wants changed about the course:\n${wrap(request)}`,
    schema: obj({ plan: PLAN, answer: S }), check: (d) => planProblem(d.plan),
  });
  return data;
}

// ---------- 5. The look ----------
export async function look({ ai, signal }: Call, plan: Json): Promise<Json> {
  const { wrap, rule } = fence("data");
  const { data } = await ai.ask({
    purpose: "look", signal,
    system: `You choose the look of a study app for one course. Styles:
${Object.entries(STYLES).map(([id, s]) => `- ${id}: suits ${s.suits}. Its background texture is made of ${s.texture}. Hidden finds are called "${s.finds}" unless you give a better name.`).join("\n")}
style: the best fit. ownHue: true only if a color is strongly tied to this subject; then hue is its place on the color wheel (0 red, 60 yellow, 120 green, 240 blue). Otherwise false and hue 0.
texture: 24 to 40 items for the background, at most 40 characters each, correct in the subject, with nothing personal and nothing offensive.
find, finds: singular and plural name of a small thing to collect that fits the subject, at most 20 characters, lower case.
Every texture item may be at most 40 characters, find and finds at most 20.
ranks: one title for each of ${plan.phases.length + 1} steps, from newcomer to mastery. Each is playful, at most 28 characters, and fits what the phase before it taught.
${rule}`,
    prompt: `The course:\n${wrap(JSON.stringify({ title: plan.title, subject: plan.subject, audience: plan.audience, phases: plan.phases.map((p: Json) => p.name) }))}`,
    schema: LOOK, check: (d) => (strs(d.ranks, plan.phases.length + 1, 30, 40) ? null : `ranks must have at least ${plan.phases.length + 1} titles of at most 40 characters`),
  });
  return { ...cleanTheme({ ...data, hue: data.ownHue ? data.hue : null }), find: str(data.find, 24) ?? "", finds: str(data.finds, 24) ?? "", ranks: data.ranks };
}
