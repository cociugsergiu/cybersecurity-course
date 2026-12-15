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
  /** True inside a desktop window, where the window owns the key and the folder. */
  desktop: boolean;
  setKey(key: string | null): void;
  hasKey(): boolean;
  /** The course a request is about: the one it names, else the one opened last, else the first. */
  space(id?: string | null): Promise<Space | null>;
};

export function createApp(options: { packDir: string; dataDir: string; desktop: boolean; key?: string | null }): App {
  const lib = { packDir: options.packDir, dataDir: options.dataDir };
  const settings = settingsStore(options.dataDir, { claudeCommand: !options.desktop });
  let key = options.key || null;
  const ai = createAi({ key: () => key, settings: settings.read, onUsage: settings.count });
  return {
    lib, ai, settings, desktop: options.desktop, planner: createPlanner(lib, ai), lessons: createLessonDesk(ai),
    setKey(k) { key = k || null; },
    hasKey: () => Boolean(key),
    async space(id) {
      if (id) return spaceFor(lib, id);
      const all = await listSpaces(lib), { activeCourse } = await settings.read();
      return all.find((s) => s.id === activeCourse) ?? all[0] ?? null;
    },
  };
}
