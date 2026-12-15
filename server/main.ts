// Starts the app's local server. No packages: Node runs this TypeScript directly.
//
// It listens on 127.0.0.1 only, so nothing else on the network can reach it. See http.ts for the checks on each request.
//
//   npm start      a page in your own browser, using course/ and my/ in this folder
//
// With ANTHROPIC_API_KEY set, the app can use the Anthropic API. The key stays in this process's memory only.
import { createServer } from "node:http";
import path from "node:path";
import { createApp } from "../core/app.ts";
import { APP_NAME, config } from "../core/config.ts";
import { AppError } from "../core/errors.ts";
import { codeHash, diskCode } from "./code-version.ts";
import { createGuard, send } from "./http.ts";
import { api } from "./routes.ts";
import { sendFile } from "./static.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const key = process.env.ANTHROPIC_API_KEY || null;
delete process.env.ANTHROPIC_API_KEY; // so no program started from here inherits it

const app = createApp({
  packDir: path.resolve(process.env.COURSE_PACK_DIR || path.join(ROOT, "course")),
  dataDir: path.resolve(process.env.COURSE_DATA_DIR || path.join(ROOT, "my")),
  key,
});
// Stopping the server also stops what it started.
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));
// Last resort. A promise nobody waited for failed: log it and keep serving, since each request stands on its own.
process.on("unhandledRejection", (err) => console.error("Unhandled failure (the app keeps running):", err));
// A throw nobody caught may have left the process half-way through something: log it and stop rather than run on broken.
process.on("uncaughtException", (err) => { console.error(err); process.exit(1); });

const startedWith = await codeHash(ROOT), onDisk = diskCode(ROOT);
let port = Number(process.env.PORT ?? config.port);
const guard = createGuard(() => port);

const server = createServer({
  // Slow or stalled clients cannot hold the server: the headers must arrive within 15 s and the whole request within
  // 2 minutes (the largest request, a 21 MB course import, takes well under a second on this machine). These limits
  // cover receiving the request only: an AI answer that takes minutes to write is a slow response, which they never cut.
  headersTimeout: 15_000, requestTimeout: 120_000, keepAliveTimeout: 5_000, connectionsCheckingInterval: 5_000,
}, async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const isApi = url.pathname.startsWith("/api/");
    guard.check(req, isApi);
    if (req.method !== "GET" && req.method !== "POST") throw new AppError(405, "Method not allowed");
    if (isApi) return await api(app, guard, req, res, url, async () => ({ serverCode: startedWith, diskCode: await onDisk() }));
    if (req.method !== "GET") throw new AppError(405, "Method not allowed");
    await sendFile(res, url.pathname, path.join(ROOT, "ui"));
  } catch (err) {
    const known = err instanceof AppError;
    if (!known) console.error(err);
    // A client that hung up (or was cut off for being too slow) has nobody left to answer, but a real bug is still logged.
    if (res.headersSent || !res.socket || res.socket.destroyed) return;
    send(res, known ? err.status : 500, JSON.stringify({ error: known ? err.message : "Server error; the log has the details" }));
  }
});
server.on("error", (err: any) => {
  if (err.code === "EADDRINUSE") console.error(`Port ${port} is already in use: ${APP_NAME} may be running already. Close it, or start with another port: PORT=4000 npm start`);
  else console.error(err);
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => {
  port = (server.address() as any).port;
  console.log(`${APP_NAME} is running at http://localhost:${port}`);
});
