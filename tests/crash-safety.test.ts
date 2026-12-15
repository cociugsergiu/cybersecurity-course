// A broken data file or a busy port must give a clear message, never take the whole server down mid-session.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { REPO, start, type App } from "./helpers.ts";

let app: App;
before(async () => { app = await start(); });
after(() => app.stop());

test("a hand-broken settings file does not crash the server when it writes ahead", async () => {
  await mkdir(path.join(app.root, "my"), { recursive: true });
  // Settings are read only by writing ahead here: the course is named, so the request itself never needs them.
  await writeFile(path.join(app.root, "my/settings.json"), "{ not json");
  const r = await app.raw("POST", "/api/session", { session: "p0-s1", hours: 1 }, { "X-Course": "main" });
  assert.equal(r.status, 200, r.text);
  await new Promise((resolve) => setTimeout(resolve, 300)); // give writing ahead time to fail
  const state = await app.raw("GET", "/api/state", undefined, { "X-Course": "main" });
  assert.ok(state.status > 0, "the server still answers");
});

test("a hand-broken progress file gives an error, and the server keeps answering", async () => {
  await writeFile(path.join(app.root, "my/settings.json"), "{}");
  await writeFile(path.join(app.root, "my/progress.json"), "{ not json");
  const r = await app.raw("POST", "/api/session", { session: "p0-s1", hours: 1 }, { "X-Course": "main" });
  assert.equal(r.status, 500);
  assert.match(JSON.parse(r.text).error, /progress\.json is not valid JSON/);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.ok((await app.raw("GET", "/api/state", undefined, { "X-Course": "main" })).status > 0);
});

test("a busy port gives a clear message and a non-zero exit", async () => {
  const child = spawn(process.execPath, ["server/main.ts"], { cwd: app.root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PORT: String(app.port), COURSE_CLAUDE_BIN: path.join(REPO, "tests/fixtures/fake-claude") } });
  let err = "";
  child.stderr!.on("data", (c) => (err += c));
  const code = await new Promise((resolve) => child.once("exit", resolve));
  assert.notEqual(code, 0);
  assert.match(err, /already in use/);
});
