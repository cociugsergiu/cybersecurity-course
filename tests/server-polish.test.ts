// The server's own guard rails: who may call the API, what a read may change, and what it costs to ask for the state.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { REPO, start, type App } from "./helpers.ts";
import { createGuard } from "../server/http.ts";
import { diskCode } from "../server/code-version.ts";
import { FEATURE_OF } from "../server/routes.ts";
import { appGet, appPost } from "../server/routes/app.ts";
import { courseGet, coursePost } from "../server/routes/course.ts";

let app: App;
before(async () => { app = await start(); });
after(() => app.stop());

test("the guard only answers this app's own page, or a program with no page at all", () => {
  const guard = createGuard(() => 4321);
  const req = (headers: Record<string, string>) => ({ headers: { host: "localhost:4321", ...headers } }) as any;
  const refused = (headers: Record<string, string>, api = true) => assert.throws(() => guard.check(req(headers), api), /refused|Host/);
  assert.equal(guard.check(req({}), true), undefined, "curl-like requests pass");
  guard.check(req({ "sec-fetch-site": "same-origin", origin: "http://localhost:4321" }), true);
  guard.check(req({ origin: "http://127.0.0.1:4321" }), true);
  guard.check(req({ "sec-fetch-site": "none" }), true); // typed into the address bar
  refused({ "sec-fetch-site": "cross-site" });
  refused({ "sec-fetch-site": "same-site" }); // another port on this machine
  refused({ origin: "http://localhost:4000" });
  refused({ origin: "null" });
  refused({ origin: "http://localhost:4321.evil.example" });
  refused({ host: "evil.example:4321" }, false);
  guard.check(req({ "sec-fetch-site": "cross-site" }), false); // a link from anywhere may open the page itself
});

test("other sites cannot read the API, even with a plain GET, and every response is for this page only", async () => {
  for (const headers of [{ "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-site" }, { Origin: "http://evil.example" }] as Record<string, string>[]) {
    for (const url of ["/api/state", "/api/export?kind=backup", "/api/app"]) assert.equal((await app.raw("GET", url, undefined, headers)).status, 403, `${url} ${JSON.stringify(headers)}`);
  }
  const own = await app.raw("GET", "/api/state", undefined, { "Sec-Fetch-Site": "same-origin", Origin: `http://localhost:${app.port}` });
  assert.equal(own.status, 200, own.text);
  assert.equal(own.headers["cross-origin-resource-policy"], "same-origin");
  assert.equal(own.headers["cross-origin-opener-policy"], "same-origin");
  const page = await app.raw("GET", "/", undefined, { "Sec-Fetch-Site": "cross-site" });
  assert.equal(page.status, 200, "a link from elsewhere still opens the app");
  assert.equal(page.headers["cross-origin-resource-policy"], "same-origin");
  assert.equal((await app.raw("GET", "/nope.html")).headers["cross-origin-resource-policy"], "same-origin", "errors too");
});

test("reading the state saves nothing; a finished session is saved with the next change", async () => {
  const progressFile = path.join(app.root, "my/progress.json"), answersFile = path.join(app.root, "my/answers.json");
  await app.post("pace", { pace: 2 }); // makes sure the files exist
  const { data } = await app.get("/api/state");
  // Every exercise shown, by hand, as if the mentor had edited the file: their sessions are now finished.
  const answers = JSON.parse(await readFile(answersFile, "utf8").catch(() => '{"version":1,"exercises":{},"notes":{}}'));
  for (const e of data.lessonExercises) answers.exercises[e.id] = { ...(answers.exercises[e.id] ?? {}), revealed: true };
  await writeFile(answersFile, JSON.stringify(answers));
  const before = await readFile(progressFile, "utf8"), mtime = (await stat(progressFile)).mtimeMs;
  const shown = (await app.get("/api/state")).data.progress.sessions;
  const auto = Object.keys(shown).filter((id) => shown[id].auto);
  assert.ok(auto.length > 0, "the page shows the finished session as done");
  assert.equal(await readFile(progressFile, "utf8"), before, "but the GET wrote nothing");
  assert.equal((await stat(progressFile)).mtimeMs, mtime);
  await app.post("pace", { pace: 3 });
  const saved = await app.file("my/progress.json");
  assert.equal(saved.plannedPace, 3);
  for (const id of auto) assert.equal(saved.sessions[id]?.auto, true, `${id} is saved with the next change`);
});

test("a part switched off in core/config.ts has no routes, and every switched route exists", async () => {
  assert.deepEqual(await app.get("/api/skills"), { status: 404, data: { error: "Unknown action" } }); // skills are off for now
  const all = new Set([...Object.keys(appGet), ...Object.keys(appPost), ...Object.keys(courseGet), ...Object.keys(coursePost)]);
  for (const name of Object.keys(FEATURE_OF)) assert.ok(all.has(name), `${name} is a route`);
});

test("the code on disk is hashed again only every few seconds, and a change still shows", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "code-hash-"));
  try {
    for (const d of ["core", "server"]) await mkdir(path.join(root, d));
    await writeFile(path.join(root, "core/a.ts"), "1");
    let clock = 0;
    const current = diskCode(root, 5000, () => clock);
    const first = await current();
    await writeFile(path.join(root, "core/a.ts"), "2");
    clock = 4999;
    assert.equal(await current(), first, "within the window the cached hash is used");
    clock = 5000;
    assert.notEqual(await current(), first, "after it the change shows");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("serving the page code prints no alarming experimental warning, but other warnings still show", () => {
  const script = `
    import { sendFile } from ${JSON.stringify(path.join(REPO, "server/static.ts"))};
    const res = { writeHead() {}, end(b) { if (!String(b).includes("import")) throw new Error("not served"); } };
    await sendFile(res, "/main.js", ${JSON.stringify(path.join(REPO, "ui"))});
    await sendFile(res, "/main.js", ${JSON.stringify(path.join(REPO, "ui"))});
    process.emitWarning("another warning");`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /ExperimentalWarning|stripTypeScriptTypes/);
  assert.match(r.stderr, /another warning/);
});

test("the page's state has one read path, and a real bug is logged even when the client has gone", async () => {
  const src = await readFile(path.join(REPO, "core/course-state.ts"), "utf8");
  assert.match(src, /readCourseState\(s, course, lessons\)/, "courseState reads through core/domain/state.ts");
  assert.doesNotMatch(src, /loadBonus/, "no second copy of the read-only load");
  const main = await readFile(path.join(REPO, "server/main.ts"), "utf8");
  assert.ok(main.indexOf("if (!known) console.error(err)") < main.indexOf("res.socket.destroyed"), "log first, then skip the reply");
});
