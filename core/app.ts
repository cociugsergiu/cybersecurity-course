// The app without any front end: give it folders and a key, and it can run every course in them.
import { createAi } from "./ai/index.ts";
import type { Ai } from "./ai/engine.ts";
import { createLessonDesk, type LessonDesk } from "./lessons/index.ts";
import { createPlanner, type Planner } from "./planner/index.ts";
import { listSpaces, spaceFor, type Library } from "./storage/library.ts";
import { settingsStore, type SettingsStore } from "./storage/settings.ts";
import type { Space } from "./storage/space.ts";

export type App = {
  lib: Library;
  ai: Ai;
  settings: SettingsStore;
  planner: Planner;
  lessons: LessonDesk;
  hasKey(): boolean;
  /** The course a request is about: the one it names, else the one opened last, else the first. */
  space(id?: string | null): Promise<Space | null>;
};

export function createApp(options: { packDir: string; dataDir: string; key?: string | null }): App {
  const lib = { packDir: options.packDir, dataDir: options.dataDir };
  const settings = settingsStore(options.dataDir, { claudeCommand: true });
  let key = options.key || null;
  const ai = createAi({
    key: () => key, settings: settings.read, onUsage: settings.count,
    allowed: async () => {
      const b = await settings.budget();
      return b.over ? `this month's AI budget of $${b.limit.toFixed(2)} is used up ($${b.spent.toFixed(2)} so far). Raise it in Settings, or allow AI for the rest of today there` : null;
    },
  });
  return {
    lib, ai, settings, planner: createPlanner(lib, ai), lessons: createLessonDesk(ai, async () => (await settings.read()).prepareAhead),
    hasKey: () => Boolean(key),
    async space(id) {
      if (id) return spaceFor(lib, id);
      const all = await listSpaces(lib), { activeCourse } = await settings.read();
      return all.find((s) => s.id === activeCourse) ?? all[0] ?? null;
    },
  };
}
