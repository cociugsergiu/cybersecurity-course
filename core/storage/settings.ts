// App settings and the running count of AI use. The API key is never among them: it is not written to any file.
import path from "node:path";
import type { AiSettings } from "../ai/index.ts";
import { addUsage, noUsage, type Usage } from "../ai/engine.ts";
import { config } from "../config.ts";
import { AppError } from "../errors.ts";
import type { Json } from "../types.ts";
import { locked, readJson, saveJson } from "./files.ts";

export type Settings = AiSettings & { activeCourse: string; prepareAhead: boolean };

export function settingsStore(dataDir: string, defaults: { claudeCommand: boolean }) {
  const file = path.join(dataDir, "settings.json"), usageFile = path.join(dataDir, "usage.json");
  const read = async (): Promise<Settings> => ({ engine: "auto", model: "", activeCourse: "", claudeCommand: defaults.claudeCommand, economy: true, prepareAhead: true, ...(await readJson(file)) });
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
      if (body.activeCourse !== undefined) next.activeCourse = String(body.activeCourse);
      await saveJson(file, next);
      return next;
    }),
    usage: async (): Promise<Usage> => ({ ...noUsage(), ...((await readJson(usageFile))?.total ?? {}) }),
    /** Use per kind of request, with how many requests there were. */
    byPurpose: async (): Promise<Record<string, Usage & { calls?: number }>> => (await readJson(usageFile))?.byPurpose ?? {},
    count: (purpose: string, u: Usage) => locked(async () => {
      const all = { total: noUsage(), byPurpose: {} as Record<string, Usage & { calls?: number }>, ...(await readJson(usageFile)) };
      all.total = addUsage(all.total, u);
      const before = all.byPurpose[purpose] ?? noUsage();
      all.byPurpose[purpose] = { ...addUsage(before, u), calls: (Number(before.calls) || 0) + 1 }; // calls: for averages in estimates
      await saveJson(usageFile, all);
    }),
  };
}
export type SettingsStore = ReturnType<typeof settingsStore>;
