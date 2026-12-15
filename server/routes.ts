// Matches a request to its handler. Handlers return data; they never touch the response themselves.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { config } from "../core/config.ts";
import type { Space } from "../core/storage/space.ts";
import type { Json } from "../core/types.ts";
import { sendJson, type Guard } from "./http.ts";
import { appGet, appInfo, appPost } from "./routes/app.ts";
import { courseGet, coursePost, courseState } from "./routes/course.ts";

/** Actions that may carry a whole course file. Every other request keeps the small limit. */
const BIG_BODY = new Set(["importCourse"]);

/** Actions after which the open session may have changed, so writing ahead is worth a look. */
const AHEAD_AFTER = new Set(["session", "answer", "workSubmit", "dispute"]);

export type AppContext = { app: App; query: URLSearchParams; body: Json };
export type Context = AppContext & { space: Space };
export type Routes = Record<string, (c: Context) => Promise<unknown>>;
export type AppRoutes = Record<string, (c: AppContext) => Promise<unknown>>;

export async function api(app: App, guard: Guard, req: IncomingMessage, res: ServerResponse, url: URL, extra: () => Promise<Json>) {
  const name = url.pathname.slice("/api/".length), post = req.method === "POST";
  const body = post ? await guard.readBody(req, BIG_BODY.has(name) ? config.transfer.maxBytes + 1024 * 1024 : undefined) : {};
  const context = { app, query: url.searchParams, body };
  // A page says which course it shows, so an old tab cannot write into a course opened later.
  const asked = req.headers["x-course"];
  const space = () => app.space(typeof asked === "string" ? asked : null);

  if (!post && name === "state") {
    const s = await space();
    return sendJson(res, { ...(s ? await courseState(s) : { courseId: null }), app: await appInfo(app), ...(await extra()) });
  }
  const own = post ? appPost : appGet, ofCourse = post ? coursePost : courseGet;
  if (Object.hasOwn(own, name)) return sendJson(res, await own[name](context));
  if (!Object.hasOwn(ofCourse, name)) throw new AppError(404, "Unknown action");
  const s = await space();
  if (!s) throw new AppError(404, "There is no course yet");
  const out = await ofCourse[name]({ ...context, space: s });
  // After the learner moved on, the next lesson may be written in advance (Settings decides; it does nothing otherwise).
  // Nobody waits for it, so a failure (say, a hand-edited file that is no longer valid JSON) can only be logged.
  if (post && AHEAD_AFTER.has(name)) app.lessons.ahead(s).catch((err) => console.error("Writing ahead failed:", err));
  return sendJson(res, out);
}
