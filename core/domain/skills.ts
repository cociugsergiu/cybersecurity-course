// The skill map: how solid each topic is, from the learner's own record. Topics come from the exercises (their "topic"
// field), grouped by the phase they were taught in; topics a phase still has to teach are listed from its plan.
// Strength is between 0 and 1, or null when nothing was answered yet. The weights are in config.skills.
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { loadAnswers, loadProgress, type Space } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { loadCourse, loadLessons, stateOf, type LessonInfo } from "./course.ts";
import { today } from "./dates.ts";
import { status, type Exercise } from "./exercises.ts";

const W = config.skills;
const key = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** What one exercise says about its topic, and when the learner last got it right. */
export function evidence(ex: Exercise, st: Json, warm: Json | undefined): { value: number; rightOn: string | null } | null {
  const tried = st.attempts.filter((a: Json) => a.verdict !== "pending");
  if (!tried.length) return null;
  const s = status(ex, st as any);
  const right = tried.findLast((a: Json) => a.verdict === "correct");
  let value: number = s === "done" ? (tried[0].verdict === "correct" ? W.firstTry : W.laterRight) : s === "shown" ? W.shown : W.stillOpen;
  let rightOn: string | null = right?.at?.slice(0, 10) ?? null;
  if (warm?.verdict === "correct") { value = Math.max(value, W.laterRight); rightOn = [rightOn, warm.at.slice(0, 10)].filter(Boolean).sort().at(-1)!; }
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
        const t = topics.get(key(name)) ?? { topic: name, items: [] as { value: number; rightOn: string | null }[], exercises: 0, gaps: [] as Json[], lessons: new Map<string, string>() };
        t.exercises++;
        t.lessons.set(l!.session, l!.title);
        const e = evidence(ex, stateOf(answers, ex.id), warm[ex.id]);
        if (e) t.items.push(e);
        t.gaps.push(...progress.gaps.filter((g: Json) => g.source === ex.id));
        topics.set(key(name), t);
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
