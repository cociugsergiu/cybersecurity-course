// Starts the app's local server. No packages: Node runs this TypeScript directly.
//
// It listens on 127.0.0.1 only, so nothing else on the network can reach it. See http.ts for the checks on each request.
//
//   npm start                 a page in your own browser, using course/ and my/ in this folder
//   COURSE_SHELL=<system>     started by a desktop window (see platforms/README.md): the window sends one line of JSON
//                             on standard input, {"token": "...", "key": "..."}, and waits for the "ready" line
import { createServer } from "node:http";
import path from "node:path";
import { createInterface } from "node:readline";
import { createApp } from "../core/app.ts";
import { APP_NAME, config } from "../core/config.ts";
import { AppError } from "../core/errors.ts";
import { codeHash } from "./code-version.ts";
import { createGuard, send } from "./http.ts";
import { api } from "./routes.ts";
import { sendFile } from "./static.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const shell = process.env.COURSE_SHELL || null;
if (shell && !/^[a-z]+$/.test(shell)) throw new Error("COURSE_SHELL must be the name of a folder in platforms/");

let token: string | null = null;
let key = process.env.ANTHROPIC_API_KEY || null;
delete process.env.ANTHROPIC_API_KEY; // so no program started from here inherits it

const lines = shell ? createInterface({ input: process.stdin }) : null;
if (lines) {
  const first = await new Promise<string>((resolve) => lines.once("line", resolve));
  const hello = JSON.parse(first);
  if (typeof hello.token !== "string" || hello.token.length < 32) throw new Error("The window must send a token of at least 32 characters");
  token = hello.token;
  key = typeof hello.key === "string" ? hello.key : null;
}

const app = createApp({
  packDir: path.resolve(process.env.COURSE_PACK_DIR || path.join(ROOT, "course")),
  dataDir: path.resolve(process.env.COURSE_DATA_DIR || path.join(ROOT, "my")),
  desktop: Boolean(shell), key,
});

// The window can change the key later. When the window goes away its end of the pipe closes, and so does this process.
lines?.on("line", (line) => { try { const m = JSON.parse(line); if ("key" in m) app.setKey(typeof m.key === "string" ? m.key : null); } catch { /* not for us */ } });
lines?.on("close", () => process.exit(0));
// Stopping the server also stops what it started.
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));

const startedWith = await codeHash(ROOT);
let port = Number(process.env.PORT ?? (shell ? 0 : config.port));
const guard = createGuard(() => port, token);

const server = createServer(async (req, res) => {
  try {
    if (!guard.check(req, res)) return;
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    if (req.method !== "GET" && req.method !== "POST") throw new AppError(405, "Method not allowed");
    if (url.pathname.startsWith("/api/")) return await api(app, guard, req, res, url, async () => ({ serverCode: startedWith, diskCode: await codeHash(ROOT) }));
    if (req.method !== "GET") throw new AppError(405, "Method not allowed");
    await sendFile(res, url.pathname, path.join(ROOT, "ui"), shell ? path.join(ROOT, "platforms", shell) : null);
  } catch (err) {
    const known = err instanceof AppError;
    if (!known) console.error(err);
    send(res, known ? err.status : 500, JSON.stringify({ error: known ? err.message : "Server error; the log has the details" }));
  }
});
// A window asks for the port it had last time. Someone else may have it by now, and then any free one will do.
server.on("error", (err: any) => {
  if (shell && err.code === "EADDRINUSE" && port) { port = 0; server.listen(0, "127.0.0.1"); } else throw err;
});
server.listen(port, "127.0.0.1", () => {
  port = (server.address() as any).port;
  console.log(shell ? JSON.stringify({ ready: true, port }) : `${APP_NAME} is running at http://localhost:${port}`);
});
