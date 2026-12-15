// App settings and the running count of AI use. The API key is never among them: it is not written to any file.
import path from "node:path";
import type { AiSettings } from "../ai/index.ts";
import { addUsage, noUsage, type Usage } from "../ai/engine.ts";
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import type { Json } from "../types.ts";
import { locked, readJson, saveJson } from "./files.ts";

/** The spending limit a new install starts with, in dollars a month at API prices: enough for a course plan and a month of
 *  lessons, small enough that nothing runs up a surprise. Changeable in Settings; 0 there means no limit. A limit saved
 *  before, 0 included, is kept. An install from before this default that has used AI but never saved a limit keeps what
 *  it had then, no limit, so an upgrade does not stop its AI mid-month; a new install pins the default with its first
 *  counted request, so it never flips to no limit later. */
export const DEFAULT_BUDGET = 20;

export type Settings = AiSettings & { activeCourse: string; prepareAhead: boolean; monthlyBudget: number; budgetAllowedUntil: string };

/** The month a cost is counted in, by this computer's calendar. */
export const monthOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function settingsStore(dataDir: string, defaults: { claudeCommand: boolean }) {
  const file = path.join(dataDir, "settings.json"), usageFile = path.join(dataDir, "usage.json");
  const read = async (): Promise<Settings> => {
    const saved = await readJson(file);
    const budget = saved?.monthlyBudget === undefined && (await readJson(usageFile)) ? 0 : DEFAULT_BUDGET;
    return { engine: "auto", model: "", activeCourse: "", claudeCommand: defaults.claudeCommand, economy: true, prepareAhead: true, monthlyBudget: budget, budgetAllowedUntil: "", ...saved };
  };
  return {
    read,
    /** Applies the known fields of a change, each one checked. */
    change: (body: Json) => locked(async () => {
      const next = await read();
      if (body.engine !== undefined) {
        if (!["auto", "api", "claude"].includes(body.engine)) throw new AppError(400, "Unknown engine");
        next.engine = body.engine;
      }
      if (body.model !== undefined) {
        if (body.model !== "" && !(config.ai.models as readonly string[]).includes(body.model)) throw new AppError(400, "Unknown model");
        next.model = body.model;
      }
      if (body.claudeCommand !== undefined) {
        if (typeof body.claudeCommand !== "boolean") throw new AppError(400, "claudeCommand must be true or false");
        next.claudeCommand = body.claudeCommand;
      }
      for (const flag of ["economy", "prepareAhead"] as const) if (body[flag] !== undefined) {
        if (typeof body[flag] !== "boolean") throw new AppError(400, `${flag} must be true or false`);
        next[flag] = body[flag];
      }
      if (body.monthlyBudget !== undefined) {
        const n = Number(body.monthlyBudget);
        if (!Number.isFinite(n) || n < 0 || n > 100_000) throw new AppError(400, "The budget must be a number of dollars, or 0 for none");
        next.monthlyBudget = Math.round(n * 100) / 100;
      }
      if (body.allowToday === true) { const end = new Date(); end.setHours(23, 59, 59, 999); next.budgetAllowedUntil = end.toISOString(); }
      if (body.activeCourse !== undefined) next.activeCourse = String(body.activeCourse);
      await saveJson(file, next);
      return next;
    }),
    usage: async (): Promise<Usage> => ({ ...noUsage(), ...((await readJson(usageFile))?.total ?? {}) }),
    /** This month's spending against the budget. over: no new requests may start (unless allowed for today). pending:
     *  dollars that requests still running are expected to cost; they count as spent for over, so requests started
     *  together cannot all slip under the limit. */
    budget: async (pending = 0) => {
      const s = await read(), spent = Number((await readJson(usageFile))?.months?.[monthOf()]) || 0, limit = s.monthlyBudget;
      const allowed = Boolean(s.budgetAllowedUntil) && Date.parse(s.budgetAllowedUntil) > Date.now();
      const soon = spent + (Number.isFinite(pending) && pending > 0 ? pending : 0);
      return { limit, spent, share: limit > 0 ? spent / limit : 0, warn: limit > 0 && spent >= limit * config.budget.warnAt, over: limit > 0 && soon >= limit && !allowed, allowedToday: allowed };
    },
    /** Use per kind of request, with how many requests there were. */
    byPurpose: async (): Promise<Record<string, Usage & { calls?: number }>> => (await readJson(usageFile))?.byPurpose ?? {},
    count: (purpose: string, u: Usage) => locked(async () => {
      const had = await readJson(usageFile), saved = await readJson(file);
      if (!had && saved?.monthlyBudget === undefined) await saveJson(file, { ...saved, monthlyBudget: DEFAULT_BUDGET }); // a new install keeps its default
      const all: Json = { total: noUsage(), byPurpose: {} as Record<string, Usage & { calls?: number }>, ...had };
      all.total = addUsage(all.total, u);
      all.months = { ...all.months, [monthOf()]: (Number(all.months?.[monthOf()]) || 0) + (Number(u.cost) || 0) };
      const before = all.byPurpose[purpose] ?? noUsage();
      all.byPurpose[purpose] = { ...addUsage(before, u), calls: (Number(before.calls) || 0) + 1 }; // calls: for averages in estimates
      await saveJson(usageFile, all);
    }),
  };
}
export type SettingsStore = ReturnType<typeof settingsStore>;
