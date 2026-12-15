// Files for the page. Scripts are TypeScript on disk; their types are stripped on the way out, so there is no build step.
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { AppError } from "../core/errors.ts";
import { send } from "./http.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
};

/** roots: the shared page code, and optionally one folder with a system's own additions under /platform/. */
export async function sendFile(res: ServerResponse, route: string, ui: string, platform: string | null) {
  const name = route === "/" ? "index.html" : route.slice(1);
  // Plain folder and file names only: no dot at the start of a part, so ".." can never appear.
  if (!/^([a-z0-9][a-z0-9-]*\/)*[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*$/i.test(name)) throw new AppError(404, "Not found");
  const type = TYPES[path.extname(name)];
  if (!type) throw new AppError(404, "Not found");
  // Systems without additions of their own get an empty stylesheet instead of an error in the console.
  if (name === "platform.css") return send(res, 200, platform ? await readFile(path.join(platform, "platform.css")).catch(() => "") : "", type);
  try {
    if (name.endsWith(".js")) return send(res, 200, stripTypeScriptTypes(await readFile(path.join(ui, name.slice(0, -3) + ".ts"), "utf8")), type);
    return send(res, 200, await readFile(path.join(ui, name)), type);
  } catch (err: any) {
    if (err.code === "ENOENT" || err.code === "EISDIR") throw new AppError(404, "Not found");
    throw err;
  }
}
