// The skill map: how solid each topic is, from the learner's own record. Topics come from the exercises (their "topic"
// field), grouped by the phase they were taught in; topics a phase still has to teach are listed from its plan.
// Strength is between 0 and 1, or null when nothing was answered yet. The weights are in config.skills.
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { loadAnswers, loadProgress, type Space } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { loadCourse, loadLessons, stateOf, type LessonInfo } from "./course.ts";
import { localDay, today } from "./dates.ts";
import { status, type Exercise } from "./exercises.ts";

const W = config.skills;
const SMALL = new Set(["the", "a", "an", "of", "and", "to", "in", "on", "for", "with", "its", "your"]);
/** The words of a topic name that matter: lower case, no punctuation, no small words, no plural s. */
export const topicWords = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s-]/g, " ").split(/[\s-]+/)
  .filter((w) => w && !SMALL.has(w)).map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
const key = (t: string) => topicWords(t).sort().join(" ");
/** Two names for the same topic: the same words, or nearly (at least 80% shared, for names of three words or more). */
export function sameTopic(a: string, b: string): boolean {
  const x = new Set(topicWords(a)), y = new Set(topicWords(b));
  if (!x.size || !y.size) return false;
  const shared = [...x].filter((w) => y.has(w)).length, all = new Set([...x, ...y]).size;
  return shared === all || (Math.min(x.size, y.size) >= 3 && shared / all >= 0.8);
}
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** What one exercise says about its topic, and when the learner last got it right. */
export function evidence(ex: Exercise, st: Json, warm: Json | undefined): { value: number; rightOn: string | null } | null {
  const tried = st.attempts.filter((a: Json) => a.verdict !== "pending");
  if (!tried.length) return null;
  const s = status(ex, st as any);
  const right = tried.findLast((a: Json) => a.verdict === "correct");
  let value: number = s === "done" ? (tried[0].verdict === "correct" ? W.firstTry : W.laterRight) : s === "shown" ? W.shown : W.stillOpen;
  let rightOn: string | null = right?.at ? localDay(right.at) : null;
  if (warm?.verdict === "correct") { value = Math.max(value, W.laterRight); rightOn = [rightOn, localDay(warm.at)].filter(Boolean).sort().at(-1)!; }
  return { value, rightOn };
}

/** Strength of one topic from its exercises' evidence and the gaps opened on it. */
export function strength(items: { value: number; rightOn: string | null }[], gaps: Json[], now = today()): number | null {
  if (!items.length) return null;
  let v = items.reduce((a, b) => a + b.value, 0) / items.length;
  for (const g of gaps) v += g.resolved ? W.reviewStreak * 2 : -W.openGap + W.reviewStreak * (g.streak ?? 0);
  const last = items.map((i) => i.rightOn).filter(Boolean).sort().at(-1);
  if (last) {
    const idle = days(last, now) - W.fadeAfterDays;
    if (idle > 0) v *= Math.max(W.fadeFloor, 1 - idle / W.fadeOverDays);
  }
  return Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
}

export async function skillMap(s: Space): Promise<Json> {
  if (!config.skills.enabled) throw new AppError(404, "Unknown action");
  const course = await loadCourse(s);
  const [lessons, answers, progress] = await Promise.all([loadLessons(s, course), loadAnswers(s), loadProgress(s)]);
  const warm: Json = progress.warmup?.today?.answered ?? {};
  const bySession = new Map<string, LessonInfo>(lessons.map((l) => [l.session, l]));
  const phases = course.phases.map((p: Json) => {
    const topics = new Map<string, { topic: string; items: { value: number; rightOn: string | null }[]; exercises: number; gaps: Json[]; lessons: Map<string, string> }>();
    for (let k = 1; k <= p.sessions; k++) {
      const l = bySession.get(`${p.id}-s${k}`);
      for (const ex of l?.exercises ?? []) {
        const name = String(ex.topic || ex.title || "").slice(0, 120);
        if (!name) continue;
        const found = topics.get(key(name)) ?? [...topics.values()].find((x) => sameTopic(x.topic, name));
        const t = found ?? { topic: name, items: [] as { value: number; rightOn: string | null }[], exercises: 0, gaps: [] as Json[], lessons: new Map<string, string>() };
        t.exercises++;
        t.lessons.set(l!.session, l!.title);
        const e = evidence(ex, stateOf(answers, ex.id), warm[ex.id]);
        if (e) t.items.push(e);
        t.gaps.push(...progress.gaps.filter((g: Json) => g.source === ex.id));
        if (!found) topics.set(key(name), t);
        else if (name.length < t.topic.length) t.topic = name; // the shorter name reads better
      }
    }
    const taught = [...topics.values()].map((t) => ({
      topic: t.topic, strength: strength(t.items, t.gaps), exercises: t.exercises, answered: t.items.length,
      openGaps: t.gaps.filter((g) => !g.resolved).length, lessons: [...t.lessons].map(([session, title]) => ({ session, title })),
    }));
    // What the phase plans to teach and no lesson covers yet, so the map shows the road ahead too.
    const known = new Set(taught.map((t) => key(t.topic)));
    const ahead = (p.understand ?? []).map(String).filter((t: string) => !known.has(key(t))).map((topic: string) => ({ topic, strength: null, exercises: 0, answered: 0, openGaps: 0, lessons: [], planned: true }));
    return { n: p.n, name: p.name, topics: [...taught, ...(taught.length ? [] : ahead)] };
  });
  return { phases };
}
