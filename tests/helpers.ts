// Starts the real server on a throwaway copy of the fixture course, so tests never touch a learner's files.
import { spawn, type ChildProcess } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";

export const REPO = path.resolve(import.meta.dirname, "..");
export const CODE = existsSync(path.join(REPO, "server")) ? ["core", "server", "ui"] : ["app"];
const ENTRY = existsSync(path.join(REPO, "server")) ? "server/main.ts" : "app/server.ts";

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as any; s.close(() => resolve(port)); });
});

export type App = Awaited<ReturnType<typeof start>>;
export async function start(env: Record<string, string> = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "course-test-"));
  for (const d of CODE) await cp(path.join(REPO, d), path.join(root, d), { recursive: true });
  await cp(path.join(REPO, "tests/fixtures/course"), path.join(root, "course"), { recursive: true });
  await cp(path.join(REPO, "package.json"), path.join(root, "package.json"));
  const port = await freePort();
  let child: ChildProcess;
  const run = async () => {
    child = spawn(process.execPath, [ENTRY], { cwd: root, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, PORT: String(port), COURSE_CLAUDE_BIN: path.join(REPO, "tests/fixtures/fake-claude"), ...env } });
    await new Promise<void>((resolve, reject) => {
      let err = "";
      child.stderr!.on("data", (c) => (err += c));
      child.stdout!.once("data", () => resolve());
      child.once("exit", (c) => reject(new Error(`server exited ${c}: ${err}`)));
    });
  };
  await run();
  const raw = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; text: string; headers: any }>((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body);
    const req = httpRequest({ host: "127.0.0.1", port, method, path: url, headers: { Host: `localhost:${port}`, ...(data ? { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(data)) } : {}), ...headers } }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c)).on("end", () => resolve({ status: res.statusCode!, text, headers: res.headers }));
    });
    req.on("error", reject);
    req.end(data);
  });
  const json = async (method: string, url: string, body?: unknown) => { const r = await raw(method, url, body); return { status: r.status, data: JSON.parse(r.text) }; };
  const kill = () => new Promise<void>((r) => { child.once("exit", () => r()); child.kill(); });
  return {
    root, port, raw, get: (u: string) => json("GET", u), post: (a: string, b: unknown = {}) => json("POST", "/api/" + a, b),
    file: async (p: string) => JSON.parse(await readFile(path.join(root, p), "utf8")),
    restart: async () => { await kill(); await run(); },
    stop: async () => { await kill(); await rm(root, { recursive: true, force: true }); },
  };
}
