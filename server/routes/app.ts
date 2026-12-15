// Everything about the app itself: the library of courses, settings and AI access.
import { APP_NAME, config } from "../../core/config.ts";
import { describe, listSpaces, spaceFor } from "../../core/storage/library.ts";
import type { App } from "../../core/app.ts";
import type { Json } from "../../core/types.ts";
import type { AppRoutes } from "../routes.ts";

/** Never includes the key, only whether there is one. */
export async function appInfo(app: App): Promise<Json> {
  const [settings, ai, usage, spaces] = await Promise.all([app.settings.read(), app.ai.status(), app.settings.usage(), listSpaces(app.lib)]);
  return {
    name: APP_NAME, desktop: app.desktop,
    settings: { engine: settings.engine, model: settings.model, claudeCommand: settings.claudeCommand }, models: config.ai.models,
    ai: { ...ai, hasKey: app.hasKey() }, usage,
    courses: (await Promise.all(spaces.map(describe))).filter(Boolean),
  };
}

export const appGet: AppRoutes = {
  app: ({ app }) => appInfo(app),
};

export const appPost: AppRoutes = {
  async settings({ app, body }) {
    const { engine, model, claudeCommand } = body;
    await app.settings.change({ engine, model, claudeCommand });
    return appInfo(app);
  },
  async openCourse({ app, body }) {
    const s = spaceFor(app.lib, String(body.id ?? ""));
    await app.settings.change({ activeCourse: s.id });
    return { id: s.id };
  },
};
