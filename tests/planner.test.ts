// A course from a description: planning, resuming, lessons written in the app, and handing in work.
import assert from "node:assert/strict";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { after, before, test } from "node:test";
import { start, type App } from "./helpers.ts";

const fail = path.join(os.tmpdir(), `fake-fail-${process.pid}`), log = path.join(os.tmpdir(), `fake-log-${process.pid}`);
let app: App;
before(async () => { app = await start({ FAKE_CLAUDE_FAIL: fail, FAKE_CLAUDE_LOG: log }); });
after(async () => { await app.stop(); await rm(fail, { force: true }); await rm(log, { force: true }); });

async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
  for (let i = 0; i < 200; i++) { const v = await read(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error("took too long");
}
const draft = (id: string) => app.get("/api/draft?id=" + id).then((r) => r.data);
const settled = (id: string) => until(() => draft(id), (d) => d.status !== "running");
const about = { background: "I am a nurse called PERSONAL-NAME in a hospital", goal: "Spanish", reason: "For my job; patients", level: "new", target: "basics", approach: "doing", hours: 4 };
let id = "", course = "";
const inCourse = async (method: string, url: string, body?: unknown) => { const r = await app.raw(method, url, body, { "X-Course": course }); return { status: r.status, data: JSON.parse(r.text), text: r.text }; };

test("a plan waits for answers, survives a failure, and passes two rounds of separate reviews", async () => {
  assert.equal((await app.post("draftCreate", { ...about, goal: "x" })).status, 400);
  assert.equal((await app.post("draftCreate", { ...about, level: "" })).status, 400);
  assert.equal((await app.post("draftCreate", { ...about, goal: "x".repeat(301) })).status, 400);
  id = (await app.post("draftCreate", about)).data.id;
  const asked = await settled(id);
  assert.equal(asked.status, "waiting");
  assert.equal(asked.questions[0].question, "What level?");
  assert.equal(asked.questions[0].options.length, 3);
  await writeFile(fail, "You are an experienced teacher who designs"); // one of the two reviewers fails
  await app.post("draftAnswer", { id, answers: ["beginner"] });
  const failed = await settled(id);
  assert.equal(failed.status, "failed");
  assert.match(failed.error, /limit reached/);
  await rm(fail);
  const before = (await readFile(log, "utf8")).split("\n").length;
  await app.post("draftResume", { id });
  const done = await settled(id);
  assert.equal(done.status, "ready");
  assert.equal(done.plan.title, "Spanish revised");
  assert.equal(done.rounds[0].length, 2);
  assert.deepEqual(done.rounds[0].map((x: any) => x.changed), [true, false]);
  assert.deepEqual(done.sources.map((s: any) => s.url), ["https://example.org/a"]); // no script address
  const calls = (await readFile(log, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(calls.length - before + 1, 5); // teaching review, revision, two new reviewers, look: nothing repeated
  for (const c of calls) assert.ok(["", "WebSearch"].includes(c.tools));
  for (const c of calls.filter((c) => c.tools === "WebSearch")) for (const personal of [about.background, about.reason, "beginner"]) assert.ok(!c.input.includes(personal), "personal text in a web request");
});

test("the learner can ask for changes, and accepting makes a course with nothing personal in its pack", async () => {
  await app.post("draftChange", { id, request: "more speaking" });
  const changed = await settled(id);
  assert.equal(changed.plan.title, "Spanish as wished");
  assert.equal(changed.changes[0].request, "more speaking");
  course = (await app.post("draftAccept", { id })).data.id;
  assert.equal(course, "spanish-as-wished");
  const pack = path.join(app.root, "my/courses", course, "pack");
  for (const f of await readdir(pack)) assert.doesNotMatch(await readFile(path.join(pack, f), "utf8"), /PERSONAL-NAME/);
  const { data } = await app.get("/api/state"); // the new course is open now
  assert.equal(data.courseId, course);
  assert.deepEqual(data.course.texture, ["hola", "gracias"]);
  assert.equal(data.course.labels.finds, "flags"); // every course has the one look, so its finds are flags
  assert.equal(data.course.theme, undefined);
  assert.equal(data.progress.plannedPace, 4);
  assert.equal(data.app.drafts.length, 0);
  assert.equal(data.app.courses.length, 2);
});

test("a lesson is written and checked, without its answers reaching the page", async () => {
  await inCourse("POST", "/api/lessonWrite", {});
  await until(() => inCourse("GET", "/api/lessonJob"), (r) => !r.data.running);
  const l = await inCourse("GET", "/api/lesson?session=p0-s1");
  assert.equal(l.data.exercises.length, 4);
  assert.match(l.data.markdown, /example\.org\/read/);
  assert.doesNotMatch(l.text, /SECRET/);
  for (const [exercise, answer] of [["w-p0-s1-1", [1]], ["w-p0-s1-2", 5], ["w-p0-s1-4", "because"]] as const) assert.equal((await inCourse("POST", "/api/answer", { exercise, answer, confidence: "high" })).data.exercise.status, "done");
  const items = l.data.exercises[2].items, key = (t: string) => items.find((i: any) => i.text === t).key;
  const last = await inCourse("POST", "/api/answer", { exercise: "w-p0-s1-3", answer: [key("1"), key("2"), key("3")], confidence: "high" });
  assert.equal(last.data.progress.sessions["p0-s1"].auto, true);
});

test("work is reviewed against hidden criteria; only complete work closes the session", async () => {
  await inCourse("POST", "/api/lessonWrite", {});
  await until(() => inCourse("GET", "/api/lessonJob"), (r) => !r.data.running);
  assert.doesNotMatch((await inCourse("GET", "/api/state")).text, /SECRET/);
  const w = await inCourse("GET", "/api/work?session=p0-s2");
  assert.equal(w.data.hintsLeft, 2);
  assert.doesNotMatch(w.text, /SECRET/);
  assert.deepEqual((await inCourse("POST", "/api/workHint", { session: "p0-s2" })).data.hints, ["first hint"]);
  const weak = await inCourse("POST", "/api/workSubmit", { session: "p0-s2", text: "WEAK work, but a real attempt" });
  assert.equal(weak.data.work.attempts[0].accepted, false);
  assert.equal(weak.data.progress.sessions["p0-s2"], undefined);
  assert.equal(weak.data.progress.gaps.at(-1).topic, "verbs");
  const good = await inCourse("POST", "/api/workSubmit", { session: "p0-s2", text: "Strong work with everything in it" });
  assert.equal(good.data.work.attempts[1].accepted, true);
  assert.equal(good.data.progress.portfolio.length, 1);
  await inCourse("POST", "/api/lessonWrite", {}); // the checkpoint
  await until(() => inCourse("GET", "/api/lessonJob"), (r) => !r.data.running);
  const passed = await inCourse("POST", "/api/workSubmit", { session: "p0-s3", text: "The whole checkpoint, done alone" });
  assert.deepEqual(passed.data.progress.checkpointsPassed, [0]);
});

test("courses keep to themselves", async () => {
  const main = JSON.parse((await app.raw("GET", "/api/state", undefined, { "X-Course": "main" })).text);
  assert.deepEqual(main.progress.sessions, {});
  for (const bad of ["../..", "nope", "main/..", "%2e%2e"]) assert.equal((await app.raw("GET", "/api/state", undefined, { "X-Course": bad })).status, 404, bad);
  assert.equal((await app.get("/api/draft?id=../settings")).status, 404);
});

test("a plan cut off by closing the app is offered again", async () => {
  const slow = await start({ FAKE_CLAUDE_DELAY: "400" });
  try {
    const made = (await slow.post("draftCreate", { ...about, goal: "NOASK piano" })).data.id;
    await until(() => slow.get("/api/draft?id=" + made), (r) => r.data.steps[1].state === "current");
    await slow.restart();
    const d = (await slow.get("/api/draft?id=" + made)).data;
    assert.equal(d.status, "paused");
    assert.equal(d.steps[0].state, "done");
    await slow.post("draftResume", { id: made });
    await slow.post("draftStop", { id: made });
    assert.equal((await until(() => slow.get("/api/draft?id=" + made), (r) => r.data.status !== "running")).data.status, "paused");
  } finally { await slow.stop(); }
});
