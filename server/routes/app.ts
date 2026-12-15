// Everything about the app itself: the library of courses, settings and AI access.
import { APP_NAME, config } from "../../core/config.ts";
import { planEstimates } from "../../core/ai/estimate.ts";
import { describe, listSpaces, spaceFor } from "../../core/storage/library.ts";
import { importCourse } from "../../core/storage/transfer.ts";
import type { App } from "../../core/app.ts";
import type { Json } from "../../core/types.ts";
import type { AppContext, AppRoutes } from "../routes.ts";

/** Never includes the key, only whether there is one. */
export async function appInfo(app: App): Promise<Json> {
  const [settings, ai, usage, spaces, drafts, seen, budget] = await Promise.all([app.settings.read(), app.ai.status(), app.settings.usage(), listSpaces(app.lib), app.planner.list(), app.settings.byPurpose(), app.settings.budget()]);
  const strong = settings.model || config.ai.model;
  return {
    name: APP_NAME,
    settings: { engine: settings.engine, model: settings.model, claudeCommand: settings.claudeCommand, economy: settings.economy, prepareAhead: settings.prepareAhead }, models: config.ai.models,
    fastModel: config.ai.fastModel, planCost: planEstimates(seen, { strong, fast: config.ai.fastModel, economy: settings.economy }),
    ai: { ...ai, hasKey: app.hasKey() }, usage, budget,
    limits: config.planner.text,
    /** Optional parts of the app, each switched in core/config.ts. The page hides what is off. */
    features: { boss: config.boss.enabled, chat: config.chat.enabled, warmup: config.warmup.enabled, skills: config.skills.enabled, collection: config.collection.enabled, disputes: config.disputes.enabled, transfer: config.transfer.enabled }, drafts, courses: (await Promise.all(spaces.map(describe))).filter(Boolean),
  };
}

export const appGet: AppRoutes = {
  app: ({ app }) => appInfo(app),
  draft: ({ app, query }) => app.planner.view(query.get("id")),
};

export const appPost: AppRoutes = {
  async settings({ app, body }) {
    const { engine, model, claudeCommand, economy, prepareAhead, monthlyBudget, allowToday } = body;
    await app.settings.change({ engine, model, claudeCommand, economy, prepareAhead, monthlyBudget, allowToday });
    return appInfo(app);
  },
  async openCourse({ app, body }) {
    const s = spaceFor(app.lib, String(body.id ?? ""));
    await app.settings.change({ activeCourse: s.id });
    return { id: s.id };
  },
  draftCreate: ({ app, body }) => app.planner.create(body),
  importCourse: ({ app, body }) => importCourse(app.lib, body.file),
  async draftAccept({ app, body }) {
    const made = await app.planner.accept(body);
    await app.settings.change({ activeCourse: made.id });
    return made;
  },
  ...Object.fromEntries((["answer", "resume", "stop", "change", "remove"] as const).map((name) =>
    ["draft" + name[0].toUpperCase() + name.slice(1), async ({ app, body }: AppContext) => { await app.planner[name](body); return {}; }])),
};
