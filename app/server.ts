// Local tracker server. No dependencies: Node runs this TypeScript file directly.
//
// Security notes (you will review this file yourself in Phase 3):
// - listens on 127.0.0.1 only, so nothing else on the network can reach it
// - checks the Host header, which blocks DNS-rebinding attacks from web pages
// - state-changing requests must be JSON and same-origin, which blocks cross-site form posts
// - file reads are confined to course/, file writes to my/progress.json
// - every value written to disk is validated first

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT) || 4310;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "app", "public");
const COURSE_DIR = path.join(ROOT, "course");
const MY_DIR = path.join(ROOT, "my");
const PROGRESS_FILE = path.join(MY_DIR, "progress.json");
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

type Json = Record<string, unknown>;

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function emptyProgress(): Json {
  return {
    version: 1, startDate: today(), plannedPace: 3,
    sessions: {}, tasks: {}, exercises: {}, gaps: [], portfolio: [], checkpointsPassed: [],
  };
}

async function loadCourse(): Promise<any> {
  return JSON.parse(await readFile(path.join(COURSE_DIR, "course.json"), "utf8"));
}

async function loadProgress(): Promise<any> {
  try {
    return { ...emptyProgress(), ...JSON.parse(await readFile(PROGRESS_FILE, "utf8")) };
  } catch (err: any) {
    if (err.code !== "ENOENT") throw err;
    const fresh = emptyProgress(); // first run for a new learner
    await saveProgress(fresh);
    return fresh;
  }
}

async function saveProgress(progress: Json): Promise<void> {
  await mkdir(MY_DIR, { recursive: true });
  const tmp = PROGRESS_FILE + ".tmp";
  await writeFile(tmp, JSON.stringify(progress, null, 2) + "\n");
  await rename(tmp, PROGRESS_FILE); // atomic: a crash never leaves a half-written file
}

function validSessionIds(course: any): Set<string> {
  const ids = new Set<string>();
  for (const p of course.phases) for (let k = 1; k <= p.sessions; k++) ids.add(`${p.id}-s${k}`);
  return ids;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function text(v: unknown, max: number, name: string): string {
  if (typeof v !== "string" || v.length > max) throw new HttpError(400, `${name} must be text of at most ${max} characters`);
  return v.trim();
}
function num(v: unknown, min: number, max: number, name: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new HttpError(400, `${name} must be a number from ${min} to ${max}`);
  return v;
}

async function readBody(req: IncomingMessage): Promise<Json> {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) throw new HttpError(415, "Send JSON");
  const origin = req.headers.origin;
  if (origin && !ALLOWED_HOSTS.has(origin.replace(/^http:\/\//, ""))) throw new HttpError(403, "Cross-site request refused");
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new HttpError(413, "Request too large");
    chunks.push(chunk);
  }
  let body: unknown;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new HttpError(400, "Body is not valid JSON"); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Body must be a JSON object");
  return body as Json;
}

const actions: Record<string, (body: Json, progress: any, course: any) => void> = {
  // Tick or untick one task of a session's checklist.
  task(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new HttpError(400, "Unknown session");
    const index = num(body.index, 0, 49, "index");
    if (!Number.isInteger(index) || typeof body.done !== "boolean") throw new HttpError(400, "Bad task");
    const list: boolean[] = progress.tasks[session] ?? [];
    while (list.length <= index) list.push(false);
    list[index] = body.done;
    progress.tasks[session] = list;
  },
  // Mark a session complete and log the time it took.
  session(body, progress, course) {
    const session = text(body.session, 20, "session");
    if (!validSessionIds(course).has(session)) throw new HttpError(400, "Unknown session");
    const entry: Json = {
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) ? body.date : today(),
      hours: num(body.hours, 0.25, 24, "hours"),
      notes: text(body.notes ?? "", 2000, "notes"),
    };
    if (body.quizTotal != null && body.quizTotal !== 0) {
      const total = num(body.quizTotal, 1, 200, "quiz total");
      entry.quiz = { score: num(body.quizScore, 0, total, "quiz score"), total };
    }
    progress.sessions[session] = entry;
  },
  // Undo a completion logged by mistake.
  reopen(body, progress) {
    delete progress.sessions[text(body.session, 20, "session")];
  },
  pace(body, progress) {
    progress.plannedPace = num(body.pace, 0.5, 14, "pace");
  },
  gapAdd(body, progress) {
    const topic = text(body.topic, 200, "topic");
    if (!topic) throw new HttpError(400, "Give the gap a topic");
    progress.gaps.push({
      id: "g" + Date.now().toString(36), topic, notes: text(body.notes ?? "", 2000, "notes"),
      noted: today(), source: "self", reviewDue: today(), resolved: null,
    });
  },
  gapResolve(body, progress) {
    const gap = progress.gaps.find((g: any) => g.id === body.id);
    if (!gap) throw new HttpError(404, "No such gap");
    gap.resolved = body.resolved === false ? null : today();
  },
};

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
};

function send(res: ServerResponse, status: number, body: string | Buffer, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    "Referrer-Policy": "no-referrer",
  });
  res.end(body);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (!ALLOWED_HOSTS.has(req.headers.host ?? "")) throw new HttpError(403, "Unexpected Host header");
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const route = url.pathname;

  if (req.method === "GET" && route === "/api/state") {
    return send(res, 200, JSON.stringify({ course: await loadCourse(), progress: await loadProgress(), today: today() }));
  }

  if (req.method === "GET" && route === "/api/lesson") {
    // Only Markdown files inside course/ can be read, whatever the path says.
    const wanted = path.resolve(COURSE_DIR, url.searchParams.get("path") ?? "");
    if (!wanted.startsWith(COURSE_DIR + path.sep) || path.extname(wanted) !== ".md") throw new HttpError(400, "Not a course lesson");
    try { return send(res, 200, await readFile(wanted, "utf8"), "text/plain; charset=utf-8"); }
    catch { throw new HttpError(404, "Lesson file not found"); }
  }

  if (req.method === "POST" && route.startsWith("/api/")) {
    const action = actions[route.slice(5)];
    if (!action || !Object.hasOwn(actions, route.slice(5))) throw new HttpError(404, "Unknown action");
    const body = await readBody(req);
    const [course, progress] = await Promise.all([loadCourse(), loadProgress()]);
    action(body, progress, course);
    await saveProgress(progress);
    return send(res, 200, JSON.stringify({ progress }));
  }

  if (req.method === "GET") {
    const name = route === "/" ? "index.html" : route.slice(1);
    if (!/^[a-z0-9.-]+$/i.test(name)) throw new HttpError(404, "Not found");
    if (name === "app.js") {
      // The browser cannot run TypeScript, so the types are stripped on the way out.
      const source = await readFile(path.join(PUBLIC, "app.ts"), "utf8");
      return send(res, 200, stripTypeScriptTypes(source), TYPES[".js"]);
    }
    const type = TYPES[path.extname(name)];
    if (!type) throw new HttpError(404, "Not found");
    try { return send(res, 200, await readFile(path.join(PUBLIC, name)), type); }
    catch { throw new HttpError(404, "Not found"); }
  }

  throw new HttpError(405, "Method not allowed");
}

createServer((req, res) => {
  handle(req, res).catch((err) => {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    send(res, status, JSON.stringify({ error: status === 500 ? "Server error; see the terminal" : err.message }));
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Course tracker running at http://localhost:${PORT}`);
});
