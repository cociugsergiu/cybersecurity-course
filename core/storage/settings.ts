// App settings and the running count of AI use. The API key is never among them: it is not written to any file.
import path from "node:path";
import type { AiSettings } from "../ai/index.ts";
import { addUsage, noUsage, type Usage } from "../ai/engine.ts";
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import type { Json } from "../types.ts";
import { locked, readJson, saveJson } from "./files.ts";

export type Settings = AiSettings & { activeCourse: string; prepareAhead: boolean; monthlyBudget: number; budgetAllowedUntil: string };

/** The month a cost is counted in, by this computer's calendar. */
export const monthOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function settingsStore(dataDir: string, defaults: { claudeCommand: boolean }) {
  const file = path.join(dataDir, "settings.json"), usageFile = path.join(dataDir, "usage.json");
  const read = async (): Promise<Settings> => ({ engine: "auto", model: "", activeCourse: "", claudeCommand: defaults.claudeCommand, economy: true, prepareAhead: true, monthlyBudget: 0, budgetAllowedUntil: "", ...(await readJson(file)) });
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
    /** This month's spending against the budget. over: no new requests may start (unless allowed for today). */
    budget: async () => {
      const s = await read(), spent = Number((await readJson(usageFile))?.months?.[monthOf()]) || 0, limit = s.monthlyBudget;
      const allowed = Boolean(s.budgetAllowedUntil) && Date.parse(s.budgetAllowedUntil) > Date.now();
      return { limit, spent, share: limit > 0 ? spent / limit : 0, warn: limit > 0 && spent >= limit * config.budget.warnAt, over: limit > 0 && spent >= limit && !allowed, allowedToday: allowed };
    },
    /** Use per kind of request, with how many requests there were. */
    byPurpose: async (): Promise<Record<string, Usage & { calls?: number }>> => (await readJson(usageFile))?.byPurpose ?? {},
    count: (purpose: string, u: Usage) => locked(async () => {
      const all: Json = { total: noUsage(), byPurpose: {} as Record<string, Usage & { calls?: number }>, ...(await readJson(usageFile)) };
      all.total = addUsage(all.total, u);
      all.months = { ...all.months, [monthOf()]: (Number(all.months?.[monthOf()]) || 0) + (Number(u.cost) || 0) };
      const before = all.byPurpose[purpose] ?? noUsage();
      all.byPurpose[purpose] = { ...addUsage(before, u), calls: (Number(before.calls) || 0) + 1 }; // calls: for averages in estimates
      await saveJson(usageFile, all);
    }),
  };
}
export type SettingsStore = ReturnType<typeof settingsStore>;
