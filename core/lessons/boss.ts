// Boss fights: a short story over a phase, told in steps. Each step is an exercise with an instant check, so a fight
// costs one AI call to build and nothing to play. A hit moves the story on; a miss costs a life and may lead to a detour.
// The whole map and every answer stay on the server: the page sees only the step it is on and what already happened.
// Links only go forward, so no question ever comes back, and explanations of missed steps wait until the fight is over.
// The boss's health starts at the hits needed along the shortest path and drops only when a hit lands.
// Kept in boss.json: { bosses: { phaseId: map }, runs: { phaseId: run } }; wins go into progress.bosses.
import path from "node:path";
import { AiError, type Ai } from "../ai/engine.ts";
import { bonusExercise, exerciseGuide, exerciseSchema } from "../ai/exercise-shape.ts";
import { courseFence, fence } from "../ai/fence.ts";
import { I, list, obj, S } from "../ai/schema.ts";
import { config } from "../config.ts";
import { loadCourse, loadLessons, stateOf } from "../domain/course.ts";
import { today } from "../domain/dates.ts";
import { check, CHECKED_TYPES, cleanAnswer, emptyState, publicView, type Exercise } from "../domain/exercises.ts";
import { AppError } from "../errors.ts";
import { loadJson, locked, saveJson } from "../storage/files.ts";
import { loadAnswers, loadProgress, saveProgress, type Space } from "../storage/space.ts";
import { str } from "../validate.ts";
import type { BossFile, BossMap, BossNode, BossRun, BossWin, Json } from "../types.ts";

const B = config.boss;
const CHECKED: readonly string[] = CHECKED_TYPES;
const file = (s: Space) => path.join(s.dataDir, "boss.json");
const load = (s: Space) => loadJson(file(s), (): BossFile => ({ version: 1, bosses: {}, runs: {} }));
const building = new Set<string>();
const on = () => { if (!B.enabled) throw new AppError(404, "Unknown action"); };

/** Hits still needed from each step: the shortest path to "win" over hit links. Unreachable steps get Infinity. */
export function distances(nodes: Record<string, Pick<BossNode, "hit">>): Record<string, number> {
  const d: Record<string, number> = {};
  for (const id of Object.keys(nodes)) d[id] = Infinity;
  for (let changed = true; changed;) {
    changed = false;
    for (const [id, n] of Object.entries(nodes)) {
      const v = n.hit === "win" ? 1 : 1 + (d[n.hit] ?? Infinity);
      if (v < d[id]) { d[id] = v; changed = true; }
    }
  }
  return d;
}

/** The model's reply as a map, or the reason it does not hold together. */
export function toMap(d: Json, technical: boolean): { map?: BossMap; problem?: string } {
  const steps = Array.isArray(d.steps) ? d.steps : [];
  if (steps.length < B.minSteps || steps.length > B.maxSteps) return { problem: `give ${B.minSteps} to ${B.maxSteps} steps` };
  const nodes: Record<string, BossNode> = {};
  for (const [i, st] of steps.entries()) {
    const ex = bonusExercise(st.exercise, `boss-${i + 1}`);
    if (!ex || !CHECKED.includes(ex.type) || (!technical && ex.type === "bug")) return { problem: `step ${i + 1} needs a complete exercise of type ${CHECKED.join(", ")}` };
    const ahead = (n: number) => Number.isInteger(n) && n > i + 1 && n <= steps.length;
    const hit = st.onHit === 0 ? "win" : ahead(st.onHit) ? `s${st.onHit}` : null, miss = st.onMiss === 0 ? "escape" : ahead(st.onMiss) ? `s${st.onMiss}` : null;
    if (!hit || !miss) return { problem: `step ${i + 1}: onHit and onMiss must be later step numbers (links only go forward); onHit 0 wins the fight, onMiss 0 lets the opponent escape` };
    const story = str(st.story, 1500), hitText = str(st.hitText, 600), missText = str(st.missText, 600);
    if (!story || !hitText || !missText) return { problem: `step ${i + 1} needs story, hitText and missText` };
    nodes[`s${i + 1}`] = { story, hitText, missText, hit, miss, exercise: ex };
  }
  const dist = distances(nodes);
  if (!Number.isFinite(dist.s1) || dist.s1 < 3) return { problem: "from step 1, at least 3 hits must lead to victory (onHit 0)" };
  if (Object.values(nodes).some((n) => n.miss !== "escape" && !Number.isFinite(dist[n.miss]))) return { problem: "every onMiss must lead to a step from which victory can still be reached" };
  const name = str(d.boss, 80), intro = str(d.intro, 2000), victory = str(d.victory, 800), defeat = str(d.defeat, 800);
  if (!name || !intro || !victory || !defeat) return { problem: "boss, intro, victory and defeat are needed" };
  return { map: { boss: name, intro, victory, defeat, nodes, start: "s1", built: new Date().toISOString() } };
}

async function phaseOf(s: Space, id: string) {
  const course = await loadCourse(s);
  const phase = course.phases.find((p) => p.id === id);
  if (!phase) throw new AppError(404, "No such phase");
  const progress = await loadProgress(s);
  const done = Array.from({ length: phase.sessions }, (_, k) => `${phase.id}-s${k + 1}`).filter((x) => progress.sessions[x]).length;
  return { course, phase, progress, done, unlocked: done >= Math.ceil(phase.sessions * B.unlockShare) };
}

/** What the page sees: the current step without its answer, the lives, the boss's health, and the story so far. */
function runView(map: BossMap, run: BossRun | undefined, won: BossWin | null): Json {
  const base = { boss: map.boss, intro: map.intro, lives: B.lives, won };
  if (!run) return { ...base, state: "ready" };
  const full = distances(map.nodes)[map.start], over = run.state !== "playing";
  // Explanations of missed steps wait until the fight is over.
  const log = run.log.map((l) => (over ? l : { ...l, explanation: "" }));
  const out: Json = { ...base, state: run.state, livesLeft: run.lives, health: run.state === "won" ? 0 : run.health ?? full, fullHealth: full, log };
  if (run.state === "playing") {
    const n = map.nodes[run.node];
    out.step = { id: run.node, story: n.story, exercise: { ...publicView(n.exercise, emptyState()), needsConfidence: false, hintCount: 0, hints: [], canDispute: false, disputes: [], attempts: [] } };
  } else out.ending = run.state === "won" ? map.victory : map.defeat;
  return out;
}

export async function bossView(s: Space, query: URLSearchParams) {
  on();
  const id = String(query.get("phase") ?? "");
  const { phase, progress, done, unlocked } = await phaseOf(s, id);
  const data = await load(s), map = data.bosses[id];
  const head = { phase: { id, n: phase.n, name: phase.name, sessions: phase.sessions, done, needed: Math.ceil(phase.sessions * B.unlockShare) }, unlocked, building: building.has(`${s.id}/${id}`), required: B.requiredForCheckpoint };
  return map ? { ...head, ...runView(map, data.runs[id], progress.bosses?.[id] ?? null) } : { ...head, state: "none", won: progress.bosses?.[id] ?? null };
}

export async function bossBuild(s: Space, body: Json, ai: Ai) {
  on();
  const id = String(body.phase ?? "");
  const { course, phase, progress, unlocked } = await phaseOf(s, id);
  if (!unlocked) throw new AppError(409, "Finish more of this phase first");
  const key = `${s.id}/${id}`;
  if (building.has(key)) throw new AppError(409, "The boss is already being built");
  building.add(key);
  try {
    const [lessons, answers] = await Promise.all([loadLessons(s, course), loadAnswers(s)]);
    const mine = lessons.filter((l) => l.session.startsWith(phase.id + "-"));
    const topics = mine.map((l) => `- ${l.title}: ${[...new Set(l.exercises.map((e) => e.topic).filter(Boolean))].join("; ")}`).join("\n");
    const missed = mine.flatMap((l) => l.exercises).filter((e) => stateOf(answers, e.id).attempts.some((a) => a.verdict === "incorrect" || a.verdict === "partly")).map((e) => e.topic || e.title);
    const gaps = (progress.gaps ?? []).filter((g) => !g.resolved).map((g) => g.topic);
    const { wrap, rule } = fence(), c = courseFence();
    let map: BossMap | undefined;
    try {
      const { data } = await ai.ask({
        purpose: "boss",
        system: `You write a boss fight for a ${c.inline(course.subject)} course for ${c.inline(course.audience)}: a short, gripping scenario that tests a whole phase, played as steps.
Each step: story (2 to 4 sentences moving the scenario on, in the second person), then exercise (one question with a single right answer, answerable in under two minutes from what the phase taught), hitText (one sentence: what the right answer does to the opponent), missText (one sentence: what goes wrong).
Links go forward only, so no question is ever asked twice. onHit is the number of a later step, or 0 when this hit wins the fight. onMiss is the number of a later step a miss leads to (a detour that tests the same idea from another side, or simply the next step), or 0 when a miss here lets the opponent escape, which ends the fight: use 0 only for the final blow. Steps are numbered from 1; step 1 is the start. At least 3 hits must be needed to win from step 1, and from every step a miss leads to, victory must stay reachable.
boss: the opponent's name, fitting the subject (an incident, a rival, a broken system, a deadline). intro: 2 to 4 sentences setting the scene. victory and defeat: 1 to 3 sentences each.
Lean on the topics the learner found hard; never use anything the phase did not teach. Keep it safe and legal: attacks only in labs or with permission.
Write in the language of the course plan.
${exerciseGuide(course.technical)}
Only the types ${CHECKED.filter((t) => course.technical || t !== "bug").join(", ")} can be used here.
${rule}
${c.rule}`,
        prompt: `Phase ${phase.n}:\n${c.wrap(`${phase.name}. ${phase.why}\nCheckpoint: ${phase.checkpoint}`)}\n\nWhat the phase taught:\n${c.wrap(topics || phase.understand.join("; "))}\n\nTopics the learner found hard:\n${wrap([...missed, ...gaps].slice(0, 20).join("\n") || "(none recorded)")}\n\nWrite ${B.minSteps} to ${B.maxSteps} steps.`,
        schema: obj({ boss: S, intro: S, victory: S, defeat: S, steps: list(obj({ story: S, exercise: exerciseSchema(course.technical), hitText: S, missText: S, onHit: I, onMiss: I })) }),
        check: (d) => { const r = toMap(d, course.technical); map = r.map; return r.problem ?? null; },
      });
      void data;
    } catch (err) {
      if (err instanceof AiError) throw new AppError(503, `The boss could not be built: ${err.message}`);
      throw err;
    }
    return await locked(async () => {
      const all = await load(s);
      all.bosses[id] = map!; // set by check() whenever ask() returns
      delete all.runs[id];
      await saveJson(file(s), all);
      return bossView(s, new URLSearchParams({ phase: id }));
    });
  } finally { building.delete(key); }
}

/** Starts the fight over: full lives, from the first step. Costs nothing. */
export async function bossStart(s: Space, body: Json) {
  on();
  const id = String(body.phase ?? "");
  await locked(async () => {
    const all = await load(s), map = all.bosses[id];
    if (!map) throw new AppError(404, "There is no boss for this phase yet");
    all.runs[id] = { node: map.start, lives: B.lives, health: distances(map.nodes)[map.start], state: "playing", log: [], started: new Date().toISOString() };
    await saveJson(file(s), all);
  });
  return bossView(s, new URLSearchParams({ phase: id }));
}

export async function bossAnswer(s: Space, body: Json) {
  on();
  const id = String(body.phase ?? "");
  await locked(async () => {
    const all = await load(s), map = all.bosses[id], run = all.runs[id];
    if (!map || run?.state !== "playing") throw new AppError(409, "There is no fight going on. Start one first.");
    if (body.step !== run.node) throw new AppError(409, "That step is over. Reload the page.");
    const n = map.nodes[run.node], ex: Exercise = n.exercise;
    let answer: unknown;
    try { answer = cleanAnswer(ex, body.answer); } catch (err: any) { throw new AppError(400, err.message); }
    const hit = check(ex, answer).verdict === "correct";
    run.log.push({ story: n.story, question: ex.title, hit, text: hit ? n.hitText : n.missText, explanation: ex.explanation ?? "" });
    const dist = distances(map.nodes);
    if (hit) { run.node = n.hit; run.health = run.node === "win" ? 0 : Math.max(1, Math.min((run.health ?? dist[map.start]) - 1, dist[run.node])); } else { run.lives -= 1; run.node = n.miss; }
    if (run.node === "win") run.state = "won";
    else if (run.node === "escape" || run.lives <= 0) run.state = "lost";
    if (run.state === "won") {
      const progress = await loadProgress(s);
      const course = await loadCourse(s), phase = course.phases.find((p) => p.id === id);
      const best = progress.bosses?.[id];
      (progress.bosses ??= {})[id] = { won: best?.won ?? today(), livesLeft: Math.max(best?.livesLeft ?? 0, run.lives), wins: (best?.wins ?? 0) + 1 };
      // When the boss is required, a checkpoint whose work was already accepted passes now.
      if (B.requiredForCheckpoint && phase && progress.sessions[`${id}-s${phase.sessions}`] && !progress.checkpointsPassed.includes(phase.n)) progress.checkpointsPassed.push(phase.n);
      await saveProgress(s, progress);
    }
    await saveJson(file(s), all);
  });
  return bossView(s, new URLSearchParams({ phase: id }));
}
