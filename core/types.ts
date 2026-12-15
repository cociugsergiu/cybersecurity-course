// The shapes of the files the app reads and writes. Files can be edited by hand or come from someone else, so the loaders
// check what the app depends on (core/domain/pack.ts checkPlan, the exercise loader) and fill in the rest with defaults;
// these types describe the data after that.

/** Free-form JSON: a request body or a parsed file before it is checked, or an AI reply checked against its schema. */
export type Json = Record<string, any>;

export type { Settings } from "./storage/settings.ts";
export type { Usage as AiUsage } from "./ai/engine.ts";

// ---------- the course plan (course.json, after withDefaults and checkPlan) ----------

export type KindId = "understand" | "build" | "break";
export type Kind = { name: string; short: string; what: string };

/** One session in a phase's plan. own: written by the app for this learner, kept in their written.json. */
export type PlanEntry = { id: string; kind?: string; title?: string; tasks?: string[]; lesson?: string; exercises?: unknown[]; own?: boolean };

export type Phase = {
  n: number; id: string; slug?: string; category?: string; name: string; sessions: number; why?: string;
  understand: string[]; build: string[]; break: string[]; checkpoint?: string; note?: string;
  plan?: PlanEntry[];
};

export type Course = {
  title: string; revision?: number; subject: string; audience: string; examplesFrom: string; technical: boolean;
  lang: string; speech: { lang: string } | null; theme: import("./domain/theme.ts").Theme; labels: { find: string; finds: string };
  kinds: Record<string, Kind>; // always has understand, build and break (withDefaults)
  ranks: string[]; rules: string[]; portfolioNote: string;
  sessionHours: number; defaultPace?: number;
  categories?: Record<string, string>; milestones?: { afterSession: number; id: string; text: string }[];
  phases: Phase[];
};

// ---------- what the learner has done (progress.json) ----------

export type SessionLog = { date: string; hours: number; notes: string; quiz?: { score: number; total: number }; auto?: boolean };

/** A knowledge gap and its spaced review. source: the exercise it came from, or "self", "chat" or a session id. */
export type Gap = {
  id: string; topic: string; notes?: string; noted?: string; source?: string; priority?: boolean;
  streak?: number; reviewDue?: string; resolved?: string | null;
};

export type PortfolioItem = { title?: string; type?: string; phase?: number; location?: string; published?: boolean; session?: string; [k: string]: unknown };

export type Progress = {
  version: number; startDate: string; plannedPace: number;
  sessions: Record<string, SessionLog>; tasks: Record<string, boolean[]>; exercises: Record<string, unknown>;
  gaps: Gap[]; portfolio: PortfolioItem[]; checkpointsPassed: number[];
  reopened?: string[]; flagsFound?: number; warmup?: WarmupLog; bosses?: Record<string, BossWin>;
};

/** progress.warmup: today's set, when each exercise was last asked, the days with a finished warm-up, the best streak. */
export type WarmupLog = { today: WarmupDay | null; seen: Record<string, string>; days: string[]; best: number };
export type WarmupDay = { date: string; ids: string[]; answered: Record<string, Attempt> };

// ---------- answers (answers.json) ----------

export type Verdict = "correct" | "partly" | "incorrect" | "pending" | "self";

/** One answer to an exercise, with how it was judged. */
export type Attempt = {
  at: string; question?: string; answer?: any; confidence?: string; verdict: Verdict | string; feedback?: string;
  covered?: number[]; followUp?: string; gapTopic?: string; reteach?: string; wrong?: number[];
};

/** A learner saying an exercise was wrong, and what the check found. */
/** replaced: the attempts a corrected exercise no longer counts. */
export type Dispute = { at: string; verdict: "learner_right" | "key_stands" | string; reason: string; objection?: string; replaced?: Attempt[] };

/** Where the learner stands in one exercise. */
export type ExState = { attempts: Attempt[]; hints: number; prediction: string | null; draft: string; revealed?: boolean; covered?: number[]; disputes?: Dispute[] };

/** notes: the learner's own notes, by "session#section". */
export type Answers = { version: number; exercises: Record<string, ExState>; notes: Record<string, string> };

// ---------- sessions the app wrote for this learner (written/written.json) ----------

/** criteria and hints judge handed-in work; they never leave the server. */
export type WrittenSession = Omit<PlanEntry, "id" | "own"> & { criteria?: string[]; hints?: string[] };
export type Written = { version: number; sessions: Record<string, WrittenSession> };

/** A session as the AI writer returns it, before it is turned into a lesson file (core/lessons/write.ts). */
export type LessonDraft = {
  kind: KindId; title: string; tasks: string[];
  sections: { heading: string; body: string; exercises: Json[] }[];
  criteria: string[]; hints: string[];
};
export type Reading = { title: string; url: string; why: string };
export type LessonCheck = { issues: { where: string; problem: string; fix: string }[]; reading: Reading | null };

// ---------- bonus labs (bonus.json) and corrected exercises (fixes.json) ----------

export type BonusLab = {
  id: string; n: number; title: string; story?: string; minutes?: number; created?: string;
  funFactTitle?: string; funFact?: string; exercises: import("./domain/exercises.ts").Exercise[];
};
export type Bonus = { version: number; labs: BonusLab[] };
export type Fixes = { version: number; exercises: Record<string, import("./domain/exercises.ts").Exercise> };

// ---------- boss fights (boss.json; wins in progress.bosses) ----------

/** Where a step leads: another step ("s3"), or the end of the fight. */
export type BossLink = string;
export type BossNode = { story: string; hitText: string; missText: string; hit: BossLink; miss: BossLink; exercise: import("./domain/exercises.ts").Exercise };
export type BossMap = { boss: string; intro: string; victory: string; defeat: string; nodes: Record<string, BossNode>; start: string; built: string };
export type BossRun = {
  node: string; lives: number; health?: number; state: "playing" | "won" | "lost"; started: string;
  log: { story: string; question?: string; hit: boolean; text: string; explanation: string }[];
};
export type BossWin = { won: string; livesLeft: number; wins: number };
export type BossFile = { version: number; bosses: Record<string, BossMap>; runs: Record<string, BossRun> };
