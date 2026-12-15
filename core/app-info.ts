// What the page needs to know about the app itself: settings, AI access, costs, courses, and which optional parts are on.
import { planEstimates } from "./ai/estimate.ts";
import type { App } from "./app.ts";
import { APP_NAME, config } from "./config.ts";
import { describe, listSpaces } from "./storage/library.ts";
import type { Json } from "./types.ts";

/** Optional parts of the app, each switched in core/config.ts. The page hides what is off; the server refuses it. */
export const features = () => ({
  boss: config.boss.enabled, chat: config.chat.enabled, warmup: config.warmup.enabled, skills: config.skills.enabled,
  collection: config.collection.enabled, disputes: config.disputes.enabled, transfer: config.transfer.enabled,
});
export type Feature = keyof ReturnType<typeof features>;
/** The one answer to "is this part on?". The route table (FEATURE_OF in server/routes.ts) asks it before any action of
 *  an optional part runs, so the part's functions in core/ do not check again. Code that reaches such a function without
 *  going through a route must ask here first. */
export const featureOn = (f: Feature): boolean => features()[f];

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
    features: features(), drafts, courses: (await Promise.all(spaces.map(describe))).filter(Boolean),
  };
}
