// Files for the page. Scripts are TypeScript on disk; their types are stripped on the way out, so there is no build step.
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { AppError } from "../core/errors.ts";
import { send } from "./http.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
};

/** ui: the folder with the page code. */
export async function sendFile(res: ServerResponse, route: string, ui: string) {
  const name = route === "/" ? "index.html" : route.slice(1);
  // Plain folder and file names only: no dot at the start of a part, so ".." can never appear.
  if (!/^([a-z0-9][a-z0-9-]*\/)*[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*$/i.test(name)) throw new AppError(404, "Not found");
  const type = TYPES[path.extname(name)];
  if (!type) throw new AppError(404, "Not found");
  try {
    if (name.endsWith(".js")) return send(res, 200, stripTypeScriptTypes(await readFile(path.join(ui, name.slice(0, -3) + ".ts"), "utf8")), type);
    return send(res, 200, await readFile(path.join(ui, name)), type);
  } catch (err: any) {
    if (err.code === "ENOENT" || err.code === "EISDIR") throw new AppError(404, "Not found");
    throw err;
  }
}
