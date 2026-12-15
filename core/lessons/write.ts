// Writing one session: a writer drafts it, a second agent checks facts and answer keys (with web search), and the writer
// corrects what the check found.
import type { Ai } from "../ai/engine.ts";
import { bonusExercise, exerciseGuide, exerciseSchema } from "../ai/exercise-shape.ts";
import { courseFence, fence } from "../ai/fence.ts";
import { host } from "../ai/web.ts";
import { list, obj, oneOf, S } from "../ai/schema.ts";
import type { Exercise } from "../domain/exercises.ts";
import type { Course as CoursePlan, Json, LessonCheck, LessonDraft, Phase, Reading, WrittenSession } from "../types.ts";
import { str, strs } from "../validate.ts";

export type Brief = { course: CoursePlan; phase: Phase; k: number; session: string; checkpoint: boolean; past: { title: string; kind: string; topics: string[] }[]; gaps: string[]; profile: string };

const schema = (b: Brief) => obj({
  kind: b.checkpoint ? oneOf("break") : oneOf("understand", "build", "break"), title: S, tasks: list(S),
  sections: list(obj({ heading: S, body: S, exercises: list(exerciseSchema(b.course.technical, Boolean(b.course.speech))) })), criteria: list(S), hints: list(S),
});

/** Exercises that hold together, with their ids. The same order always gives the same ids. */
const exercises = (b: Brief, section: LessonDraft["sections"][number], from: number): Exercise[] => {
  let n = from;
  return section.exercises.map((e) => bonusExercise(e, `w-${b.session}-${++n}`)).filter(Boolean) as Exercise[];
};

function problem(b: Brief, d: Json): string | null { // d: the reply, checked here before it is a LessonDraft
  if (!str(d.title, 160)) return "title must be 1 to 160 characters";
  if (!strs(d.tasks, 2, 8, 350)) return "tasks must be 2 to 8 items of at most 350 characters";
  if (!d.sections.length || d.sections.some((s: Json) => !str(s.heading, 120) || !str(s.body, 20_000))) return "every section needs a heading and a body";
  if (d.sections.some((s: Json) => /^\s*(```|~~~)\s*exercise/im.test(s.body) || /^@@exercise/m.test(s.body))) return "exercises belong in the exercises list, not in a section's body";
  const all = d.sections.flatMap((s: Json) => s.exercises);
  if (d.kind === "understand") {
    const bad = all.filter((e: Json) => !bonusExercise(e, "w-x"));
    if (bad.length) return `these exercises miss fields their type needs: ${bad.map((e: Json) => e.title).join("; ").slice(0, 400)}`;
    return all.length < 4 ? "an understand session needs at least 4 exercises" : null;
  }
  if (all.length) return "only an understand session has exercises; put the work into the text and criteria";
  return strs(d.criteria, 3, 8, 600) ? null : "criteria must be 3 to 8 items of at most 600 characters";
}

type Course = ReturnType<typeof courseFence>;
// Everything the course pack says goes in fenced (c), since a shared pack may have been written by anyone.
const writer = (b: Brief, rule: string, c: Course) => `You write one study session of a ${c.inline(b.course.subject)} course for ${c.inline(b.course.audience)}, who study alone. Session length: about ${Number(b.course.sessionHours) || 1} hours, exercises included.
Kinds of session, by id: "understand" (${c.inline(b.course.kinds.understand.name)}): a lesson with exercises. "build" (${c.inline(b.course.kinds.build.name)}): ${c.inline(b.course.kinds.build.what)} "break" (${c.inline(b.course.kinds.break.name)}): ${c.inline(b.course.kinds.break.what)}
Choose what comes next: cover the phase's list in a sensible order over its sessions, and mix the kinds, so there are never more than two "understand" sessions in a row and what was learned gets used soon.

For an "understand" session:
- 3 to 6 sections, each teaching one idea: plain words, a concrete example from ${c.inline(b.course.examplesFrom)}, then 1 to 3 exercises on exactly that. 6 to 10 exercises in all, of mixed types. The last section asks the learner to explain the session back in one or two "explain" exercises.
- The text really teaches: complete explanations, not an outline. Every exercise can be answered from the lesson. Every checked exercise has one right answer that nobody could argue with. Rubric points are things the prompt asks for.
- Leave criteria and hints empty.
For a "build" or "break" session:
- Sections with: the task and why it matters, the exact specification, how to go about it, and what to hand in. No exercises and no worked solution. The learner hands in text: the piece itself if it is text, otherwise a precise description, log, transcript or self-check of what they did. Say exactly what to write down.
- criteria: 3 to 7 checkable points the handed-in text is judged by. Each is something the task asks for. hints: 2 to 4, smallest first, the first giving nothing away.${b.checkpoint ? `
This is the checkpoint of the phase: one practical challenge over the whole phase plus 4 to 6 short questions to answer in writing, all done without help. The criteria cover both. Leave hints empty.` : ""}

Body text is Markdown: paragraphs, one-level lists, tables, quotes, bold, italic, code blocks where useful. No headings inside a body, no images, no nested lists.${b.course.technical ? "" : " No program code and no terminal commands."}
Do not name web pages or books; a checker adds verified reading. State only facts you are sure of. Never give medical, legal or financial advice as if it were individual advice.
Exercise topics: when an exercise tests a topic named in the sessions so far, copy that name exactly, so progress on it adds up.
tasks: the learner's checklist for the session, 3 to 6 short items, starting with "Clear your review cards" when there are earlier sessions.
Lengths, in characters, at most: title 80, a task 140, a criterion 220, a hint 300.
Use the learner's background to choose examples and level, but do not mention personal details in the text.
Write in the language of the course plan.

${exerciseGuide(b.course.technical, Boolean(b.course.speech))}
${rule}
${c.rule}`;

const request = (b: Brief, wrap: (s: string) => string, c: Course) => [
  `The course and its phase ${Number(b.phase.n) || 0}:\n${c.wrap([`Course: ${b.course.title}. Phase: ${b.phase.name}. ${b.phase.why}`,
    ...(["understand", "build", "break"] as const).map((k) => `${k}: ${b.phase[k].join("; ")}`), `Checkpoint of the phase: ${b.phase.checkpoint}`].join("\n"))}`,
  `Write session ${Number(b.k) || 0} of ${Number(b.phase.sessions) || 0} of this phase.`,
  b.past.length ? `Sessions so far:\n${c.wrap(b.past.map((p) => `- [${p.kind}] ${p.title}${p.topics.length ? `: ${p.topics.join("; ")}` : ""}`).join("\n"))}` : "This is the first session of the course. Make it welcoming, and useful from the first page.",
  b.gaps.length ? `Topics the learner still finds hard. Where one fits, come back to it from a new side:\n${wrap(b.gaps.join("\n"))}` : "",
  b.profile ? `The learner:\n${wrap(b.profile)}` : "",
].filter(Boolean).join("\n\n");

export async function write(ai: Ai, b: Brief, signal: AbortSignal): Promise<LessonDraft> {
  const { wrap, rule } = fence(), c = courseFence();
  return (await ai.ask({ purpose: "lesson", signal, system: writer(b, rule, c), prompt: request(b, wrap, c), schema: schema(b), check: (d) => problem(b, d) })).data;
}

export async function check(ai: Ai, b: Brief, lesson: LessonDraft, signal: AbortSignal): Promise<LessonCheck> {
  const { wrap, rule } = fence("data"), c = courseFence();
  const { data, seen } = await ai.ask({
    purpose: "check", web: true, signal,
    system: `You check a study session written by someone else for a ${c.inline(b.course.subject)} course for ${c.inline(b.course.audience)}. You are the last one to see it before the learner, who trusts every word.
- Solve every exercise yourself before you look at its answer. Report any wrong, disputable or ambiguous answer key, any exercise the lesson does not prepare for, and any rubric point the prompt does not ask for.
- Check the facts. Search the web where you are not certain, or where something may have changed.
- Report anything unsafe, and anything that cannot be done alone in a text-only app.
issues: real mistakes only, each with the exact place, the problem and the correct version. An empty list is a good result. Style is not your concern.
reading: one page you really opened that deepens this session, as close to a primary source as possible and free to read, with one sentence on what to look for. Leave its fields empty if you found none.
Search queries contain only the subject, never anything personal.
${rule}
${c.rule}`,
    prompt: `The session:\n${wrap(JSON.stringify(lesson, null, 1))}`,
    schema: obj({ issues: list(obj({ where: S, problem: S, fix: S })), reading: obj({ title: S, url: S, why: S }) }),
  });
  const r = data.reading;
  const real = str(r.title, 200) && str(r.why, 400) && /^https?:\/\/[^\s<>"()]+$/.test(r.url) && (!seen.length || seen.some((u) => host(u) === host(r.url)));
  return { issues: data.issues.slice(0, 20), reading: real ? r : null };
}

export async function correct(ai: Ai, b: Brief, lesson: LessonDraft, issues: LessonCheck["issues"], signal: AbortSignal): Promise<LessonDraft> {
  const { wrap, rule } = fence("data"), c = courseFence();
  return (await ai.ask({
    purpose: "lesson", signal, system: `${writer(b, rule, c)}\nYou wrote the session below. A checker found the numbered mistakes. Correct each one and return the complete session; leave everything else as it was.`,
    prompt: `${request(b, wrap, c)}\n\nYour session:\n${wrap(JSON.stringify(lesson, null, 1))}\n\nMistakes:\n${wrap(issues.map((i, n) => `${n + 1}. ${i.where}: ${i.problem} Correct: ${i.fix}`).join("\n"))}`,
    schema: schema(b), check: (d) => (d.kind !== lesson.kind ? `keep the kind "${lesson.kind}"` : problem(b, d)),
  })).data;
}

/** The session as a lesson file, in the same format a mentor writes by hand, and its entry in the plan. */
export function assemble(b: Brief, d: LessonDraft, reading: Reading | null): { markdown: string; entry: WrittenSession & { lesson: string } } {
  let n = 0;
  const plain = (s: string) => s.replace(/\s+/g, " ").trim();
  const sections = d.sections.map((s) => {
    const own = d.kind === "understand" ? exercises(b, s, n) : [];
    n += s.exercises.length;
    return `## ${plain(s.heading)}\n\n${s.body.trim()}\n${own.map((e) => `\n\`\`\`exercise\n${JSON.stringify(e, null, 2)}\n\`\`\`\n`).join("")}`;
  });
  if (reading) sections.push(`## Read more\n\n[${plain(reading.title).replace(/[[\]]/g, "")}](${reading.url}). ${plain(reading.why)}\n`);
  return {
    markdown: `# ${plain(d.title)}\n\n${sections.join("\n")}`,
    entry: { kind: d.kind, title: plain(d.title), tasks: d.tasks, lesson: `lessons/${b.session}.md`, ...(d.kind === "understand" ? {} : { criteria: d.criteria, hints: b.checkpoint ? [] : strs(d.hints, 1, 5, 600) ?? [] }) },
  };
}
