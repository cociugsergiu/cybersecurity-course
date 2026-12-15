// Runs the planner: research, a draft, two rounds of independent reviews, and the learner's approval.
//
// Every stage is saved the moment it is finished, in drafts/<id>.json in the learner's data folder. Closing the app,
// a lost connection or an error costs at most the stage that was running; continuing picks up after the last saved one.
import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { AiError, type Ai } from "../ai/engine.ts";
import { today } from "../domain/dates.ts";
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import { readJson, saveJson, uniqueId } from "../storage/files.ts";
import { createSpace, type Library } from "../storage/library.ts";
import { saveProgress, loadProgress } from "../storage/space.ts";
import type { Json } from "../types.ts";
import { num, text } from "../validate.ts";
import { toCourse } from "./plan.ts";
import * as stages from "./stages.ts";

const STEPS: [string, string][] = [
  ["intake", "Reading what you wrote"], ["research", "Researching the field as it is today"], ["draft", "Writing the first plan"],
  ["review1", "First review, by two separate reviewers"], ["revise1", "Improving the plan"],
  ["review2", "Second review, by two new reviewers"], ["revise2", "Finishing the plan"], ["look", "Choosing the look"],
];
const MAX = config.planner.text;
const ID = /^[a-z0-9]{4,30}$/;

export type Planner = ReturnType<typeof createPlanner>;
export function createPlanner(lib: Library, ai: Ai) {
  const dir = path.join(lib.dataDir, "drafts");
  const file = (id: string) => path.join(dir, `${id}.json`);
  const running = new Map<string, AbortController>();

  async function read(id: unknown): Promise<Json> {
    const d = typeof id === "string" && ID.test(id) ? await readJson(file(id)) : null;
    if (!d) throw new AppError(404, "No such plan");
    return d;
  }
  const save = (d: Json) => saveJson(file(d.id), d);
  const idle = (id: string) => { if (running.has(id)) throw new AppError(409, "This plan is being worked on. Wait for it, or stop it first."); };
  // A plan marked as running that nobody is working on was cut off when the app closed.
  const statusOf = (d: Json) => (d.status === "running" && !running.has(d.id) ? "paused" : d.status);

  const newestPlan = (d: Json): Json => d.changes?.at(-1)?.plan ?? d.done.revise2?.plan ?? d.done.revise1?.plan ?? d.done.draft;
  const issuesOf = (d: Json, round: string): stages.PlanIssue[] => (["field", "teaching"] as const).flatMap((role) => (d.done[round]?.[role]?.issues ?? []).map((i: stages.PlanIssue) => ({ ...i, role })));

  /** Both reviewers of a round work at the same time. Each is saved on its own, so one failure does not waste the other. */
  async function round(d: Json, name: string, call: Parameters<typeof stages.intake>[0], before: Parameters<typeof stages.review>[4]) {
    const got: Json = (d.partial ??= {})[name] ??= {};
    const plan = newestPlan(d);
    const results = await Promise.allSettled((["field", "teaching"] as const).filter((r) => !got[r]).map(async (role) => {
      got[role] = await stages.review(call, role, plan, d.done.research, before);
      await save(d);
    }));
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    if (failed) throw failed.reason;
    delete d.partial[name];
    return got;
  }

  async function stage(name: string, d: Json, signal: AbortSignal): Promise<unknown> {
    const call = { ai, about: d.about, signal };
    switch (name) {
      case "intake": return { questions: await stages.intake(call) };
      case "research": return stages.research(call);
      case "draft": return stages.draft(call, d.done.research);
      case "review1": return round(d, name, call, null);
      case "revise1": { const issues = issuesOf(d, "review1"); return issues.length ? stages.revise(call, newestPlan(d), d.done.research, issues) : { plan: newestPlan(d), responses: [] }; }
      case "review2": return round(d, name, call, { issues: issuesOf(d, "review1"), responses: d.done.revise1.responses });
      case "revise2": { const issues = openAfterRound2(d); return issues.length ? stages.revise(call, newestPlan(d), d.done.research, issues) : { plan: newestPlan(d), responses: [] }; }
      case "look": return stages.look(call, newestPlan(d));
    }
  }
  /** New issues, and those from round 1 that a second reviewer found unsolved. */
  function openAfterRound2(d: Json): stages.PlanIssue[] {
    const first = issuesOf(d, "review1"), notes = (["field", "teaching"] as const).flatMap((r) => d.done.review2[r].earlier);
    const unsolved = first.flatMap((x, i) => { const n = notes.find((e) => e.issue === i + 1 && !e.solved); return n ? [{ ...x, problem: `${x.problem} (Raised in the first round; still open: ${n.note})` }] : []; });
    return [...unsolved, ...issuesOf(d, "review2")];
  }

  async function work(d: Json, stop: AbortController) {
    try {
      for (const [name] of STEPS) {
        if (d.done[name]) continue;
        d.stage = name;
        await save(d);
        const out = await stage(name, d, stop.signal);
        if (stop.signal.aborted) throw new AiError("stopped", "Stopped");
        d.done[name] = out;
        await save(d);
        if (name === "intake" && d.done.intake.questions.length) { d.status = "waiting"; return await save(d); }
      }
      if (d.request) {
        d.stage = "change";
        const out = await stages.change({ ai, about: d.about, signal: stop.signal }, newestPlan(d), d.done.research, d.request);
        (d.changes ??= []).push({ request: d.request, plan: out.plan, answer: out.answer });
        delete d.request;
        if (d.done.look.ranks.length < out.plan.phases.length + 1) d.done.look = await stages.look({ ai, about: d.about, signal: stop.signal }, out.plan);
      }
      d.status = "ready"; d.stage = null;
    } catch (err: any) {
      const stopped = err instanceof AiError && err.kind === "stopped";
      if (!(err instanceof AiError)) console.error(err);
      d.status = stopped ? "paused" : "failed";
      d.error = stopped ? null : err instanceof AiError ? err.message : "something went wrong in the app; the log has the details";
    } finally {
      await save(d).catch((e) => console.error(e));
      running.delete(d.id);
    }
  }
  async function run(d: Json) {
    idle(d.id);
    const stop = new AbortController();
    running.set(d.id, stop); // before the first await, so a double click cannot start it twice
    d.status = "running"; d.error = null;
    try { await save(d); } catch (err) { running.delete(d.id); throw err; } // else it would look running forever
    void work(d, stop);
  }

  return {
    async list(): Promise<Json[]> {
      const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith(".json") && ID.test(n.slice(0, -5)));
      const all = await Promise.all(names.map((n) => readFile(path.join(dir, n), "utf8").then(JSON.parse).catch(() => null)));
      return all.filter(Boolean).map((d) => ({ id: d.id, goal: String(d.about.goal).slice(0, 120), created: d.created, status: statusOf(d) })).sort((a, b) => b.created.localeCompare(a.created));
    },

    /** What the page shows. */
    async view(id: unknown): Promise<Json> {
      const d = await read(id), status = statusOf(d), at = STEPS.findIndex(([n]) => n === d.stage);
      const plan = status === "ready" ? newestPlan(d) : null, responses = (r: string) => d.done[r]?.responses ?? [];
      const answered = (issues: Json[], rs: Json[]) => issues.map((x, i) => ({ severity: x.severity, role: x.role, problem: x.problem, ...(rs.find((y: Json) => y.issue === i + 1) ?? { changed: false, answer: "" }) }));
      return {
        id: d.id, status, error: d.error ?? null, about: d.about, changing: d.stage === "change",
        steps: STEPS.map(([name, label], i) => ({ label, state: d.done[name] ? "done" : i === at && status === "running" ? "current" : "pending" })),
        questions: status === "waiting" ? d.done.intake.questions : [],
        ...(plan ? {
          plan: toCourse(plan, d.done.look),
          rounds: [answered(issuesOf(d, "review1"), responses("revise1")), answered(openAfterRound2(d), responses("revise2"))],
          verdicts: ["review1", "review2"].map((r) => (["field", "teaching"] as const).map((role) => ({ role, verdict: d.done[r][role].verdict }))),
          changes: (d.changes ?? []).map(({ request, answer }: Json) => ({ request, answer })), sources: allSources(d),
        } : {}),
      };
    },

    async create(body: Json): Promise<{ id: string }> {
      const pick = (v: unknown, name: string) => { const t = text(v, MAX.answer * 5, name); if (!t) throw new AppError(400, `Choose an answer for “${name}”`); return t; };
      const about = {
        goal: text(body.goal, MAX.goal, "What you want to learn"), reason: pick(body.reason, "Why"), level: pick(body.level, "How much you know"), target: pick(body.target, "How far you want to get"),
        approach: pick(body.approach, "How you like to learn"), background: text(body.background ?? "", MAX.background, "About you"), hours: num(body.hours, 1, 60, "Hours a week"),
      };
      if (about.goal.length < MAX.goalMin) throw new AppError(400, `Say what you want to learn, in at least ${MAX.goalMin} characters`);
      const status = await ai.status();
      if (!status.ready) throw new AppError(409, "Connect an AI in Settings first");
      const d: Json = { version: 1, id: uniqueId(), created: today(), status: "running", stage: null, about, done: {} };
      await run(d);
      return { id: d.id };
    },
    async answer(body: Json) {
      const d = await read(body.id);
      idle(d.id);
      if (d.status !== "waiting") throw new AppError(409, "This plan is not waiting for answers");
      const given = Array.isArray(body.answers) ? body.answers : [];
      d.about.answers = d.done.intake.questions.map((q: Json, i: number) => ({ question: q.question, answer: text(given[i] ?? "", MAX.answer * 6, "An answer") }));
      await run(d);
    },
    async resume(body: Json) {
      const d = await read(body.id);
      if (!["paused", "failed"].includes(statusOf(d))) throw new AppError(409, "This plan is not paused");
      await run(d);
    },
    async stop(body: Json) { const d = await read(body.id); running.get(d.id)?.abort(); },
    async change(body: Json) {
      const d = await read(body.id);
      idle(d.id);
      if (d.status !== "ready") throw new AppError(409, "This plan is not ready yet");
      d.request = text(body.request, MAX.request + 400, "Your wishes");
      if (!d.request) throw new AppError(400, "Write what you would like to change");
      await run(d);
    },
    async remove(body: Json) { const d = await read(body.id); idle(d.id); await rm(file(d.id), { force: true }); },

    /** Turns an accepted plan into a course. What is personal stays outside the pack. */
    async accept(body: Json): Promise<{ id: string }> {
      const d = await read(body.id);
      idle(d.id);
      if (d.status !== "ready") throw new AppError(409, "This plan is not ready yet");
      running.set(d.id, new AbortController());
      try {
        const plan = newestPlan(d), course = toCourse(plan, d.done.look);
        // Built aside and moved into place in one step, so a failure leaves no half course in the library.
        const s = await createSpace(lib, plan.title, async (s) => {
          await saveJson(path.join(s.packDir, "course.json"), course);
          await saveJson(path.join(s.packDir, "sources.json"), { checked: d.created, sources: allSources(d) });
          await saveJson(path.join(s.dataDir, "profile.json"), d.about);
          const progress = await loadProgress(s);
          progress.plannedPace = course.defaultPace;
          await saveProgress(s, progress);
        });
        await rm(file(d.id), { force: true });
        return { id: s.id };
      } finally { running.delete(d.id); }
    },
  };

  function allSources(d: Json): Json[] {
    const all = [d.done.research, ...["review1", "review2"].flatMap((r) => [d.done[r]?.field, d.done[r]?.teaching])].flatMap((x) => x?.sources ?? []);
    return [...new Map(all.map((s: Json) => [s.url, s])).values()];
  }
}
