// A course plan in the shape the planner writes it, the checks it has to pass, and its way into a course pack.
import { config } from "../config.ts";
import { I, list, N, obj, oneOf, S, B } from "../ai/schema.ts";
import type { Json } from "../types.ts";
import { str, strs } from "../validate.ts";

const kind = obj({ name: S, short: S, what: S });
export const PLAN = obj({
  title: S, subject: S, audience: S, examplesFrom: S, technical: B, sessionHours: N, sessionsPerWeek: N,
  kinds: obj({ understand: kind, build: kind, break: kind }),
  categories: list(S),
  phases: list(obj({ name: S, category: S, sessions: I, why: S, understand: list(S), build: list(S), break: list(S), checkpoint: S })),
  milestones: list(obj({ afterPhase: I, text: S })),
  rules: list(S), portfolioNote: S,
});

/** What keeps a plan from working as a course, or null. Written for the model, which gets to correct it. */
export function planProblem(p: Json): string | null {
  const short = (v: unknown, max: number, name: string) => (str(v, max) ? null : `${name} must be 1 to ${max} characters`);
  const basics = short(p.title, 90, "title") ?? short(p.subject, 60, "subject") ?? short(p.audience, 100, "audience") ?? short(p.examplesFrom, 100, "examplesFrom") ?? short(p.portfolioNote, 180, "portfolioNote");
  if (basics) return basics;
  if (p.sessionHours < 0.5 || p.sessionHours > 4) return "sessionHours must be from 0.5 to 4";
  if (p.sessionsPerWeek < 0.5 || p.sessionsPerWeek > 14) return "sessionsPerWeek must be from 0.5 to 14";
  for (const [id, k] of Object.entries(p.kinds as Json)) { const bad = short(k.name, 28, `kinds.${id}.name`) ?? short(k.short, 14, `kinds.${id}.short`) ?? short(k.what, 150, `kinds.${id}.what`); if (bad) return bad; }
  if (!strs(p.categories, 2, 6, 40)) return "categories must be 2 to 6 short names";
  if (p.phases.length < 3 || p.phases.length > config.planner.maxPhases) return `there must be 3 to ${config.planner.maxPhases} phases`;
  let total = 0;
  for (const [i, f] of p.phases.entries()) {
    const at = `phase ${i + 1}`;
    if (!p.categories.includes(f.category)) return `${at}: category must be copied exactly from categories`;
    if (f.sessions < 2 || f.sessions > 60) return `${at}: sessions must be from 2 to 60`;
    total += f.sessions;
    const bad = short(f.name, 80, `${at}: name`) ?? short(f.why, 300, `${at}: why`) ?? short(f.checkpoint, 400, `${at}: checkpoint`);
    if (bad) return bad;
    for (const k of ["understand", "build", "break"]) if (!strs(f[k], 1, 14, 200)) return `${at}: ${k} must have 1 to 14 items of at most 200 characters`;
  }
  if (total > config.planner.maxSessions) return `the course has ${total} sessions; the most this app can hold is ${config.planner.maxSessions}`;
  if (p.milestones.length > 5 || p.milestones.some((m: Json) => m.afterPhase < 1 || m.afterPhase > p.phases.length || !str(m.text, 160))) return "milestones must be at most 5, each with afterPhase counted from 1 and a text of at most 160 characters";
  if (p.rules.length && !strs(p.rules, 1, 5, 200)) return "rules must be at most 5, each at most 200 characters";
  return null;
}

/** The plan as a course pack's course.json. */
export function toCourse(p: Json, look: Json): Json {
  const categories = Object.fromEntries(p.categories.map((c: string, i: number) => [`c${i + 1}`, c]));
  const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "phase";
  const ends: number[] = [];
  p.phases.forEach((f: Json, i: number) => ends.push((ends[i - 1] ?? 0) + f.sessions));
  return {
    title: p.title, revision: 1, subject: p.subject, audience: p.audience, examplesFrom: p.examplesFrom, technical: p.technical,
    theme: { style: look.style, hue: look.hue, texture: look.texture }, labels: { find: look.find, finds: look.finds }, ranks: look.ranks,
    kinds: p.kinds, rules: p.rules, portfolioNote: p.portfolioNote,
    sessionHours: p.sessionHours, defaultPace: p.sessionsPerWeek, categories,
    milestones: [...p.milestones].sort((a: Json, b: Json) => a.afterPhase - b.afterPhase).map((m: Json, i: number) => ({ afterSession: ends[m.afterPhase - 1], id: "ABCDE"[i], text: m.text })),
    phases: p.phases.map((f: Json, i: number) => ({
      n: i, id: `p${i}`, slug: `${String(i).padStart(2, "0")}-${slug(f.name)}`, category: `c${p.categories.indexOf(f.category) + 1}`, name: f.name, sessions: f.sessions,
      why: f.why, understand: f.understand, build: f.build, break: f.break, checkpoint: f.checkpoint, plan: [],
    })),
  };
}

export const LOOK = obj({ style: oneOf("terminal", "manuscript", "studio", "lab", "workshop"), ownHue: B, hue: I, texture: list(S), find: S, finds: S, ranks: list(S) });
