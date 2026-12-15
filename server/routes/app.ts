// Everything about the app itself: the library of courses, settings and AI access.
import { appInfo } from "../../core/app-info.ts";
import { importCourse } from "../../core/storage/transfer.ts";
import type { AppContext, AppRoutes } from "../routes.ts";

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
  openCourse: ({ app, body }) => app.openCourse(String(body.id ?? "")),
  draftCreate: ({ app, body }) => app.planner.create(body),
  importCourse: ({ app, body }) => importCourse(app.lib, body.file),
  draftAccept: ({ app, body }) => app.acceptDraft(body),
  ...Object.fromEntries((["answer", "resume", "stop", "change", "remove"] as const).map((name) =>
    ["draft" + name[0].toUpperCase() + name.slice(1), async ({ app, body }: AppContext) => { await app.planner[name](body); return {}; }])),
};
