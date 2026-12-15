// What must not change, whatever is moved around inside: checking, secrecy, reviews, logging and request security.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { start, type App } from "./helpers.ts";

let app: App;
before(async () => { app = await start(); });
after(() => app.stop());
const SECRET = /SECRET-|RUBRIC-|CONTEXT-|REVEAL-|sha256/;
const answer = (exercise: string, a: unknown, confidence = "medium") => app.post("answer", { exercise, answer: a, confidence });

test("answers, rubrics and reveals never reach the page before they are earned", async () => {
  for (const url of ["/api/state", "/api/lesson?session=p0-s1", "/api/lesson?session=p0-s2"]) assert.doesNotMatch((await app.raw("GET", url)).text, SECRET, url);
  const { data } = await app.get("/api/lesson?session=p0-s1");
  assert.equal(data.exercises[0].hintCount, 2);
  assert.deepEqual(data.exercises[0].hints, []);
  assert.deepEqual((await app.post("hint", { exercise: "t-choice" })).data.exercise.hints, ["h1"]);
});

test("instant checks judge every exercise type", async () => {
  assert.equal((await answer("t-choice", [1])).data.exercise.status, "done");
  assert.equal((await answer("t-choice", [1])).status, 409);
  assert.equal((await answer("t-number", 101)).data.exercise.status, "done"); // within 2%
  assert.equal((await answer("t-classify", ["x", "x"], "high")).data.exercise.attempts[0].verdict, "incorrect");
  const missed = (await answer("t-classify", ["y", "x"])).data;
  assert.equal(missed.exercise.status, "shown");
  assert.equal(missed.exercise.solution.explanation, "SECRET-classify");
  const gap = missed.progress.gaps.find((g: any) => g.source === "t-classify");
  assert.equal(gap.priority, true);
  const items = (await app.get("/api/lesson?session=p0-s1")).data.exercises.find((e: any) => e.id === "t-order").items;
  const key = (t: string) => items.find((i: any) => i.text === t).key;
  assert.equal((await answer("t-order", [key("first"), key("second"), key("third")], "low")).data.exercise.status, "done");
  assert.equal((await answer("t-bug", 2)).data.exercise.status, "done");
  assert.equal((await answer("t-output", "nope")).data.exercise.attempts[0].verdict, "incorrect");
  assert.equal((await answer("t-output", "Hello")).data.exercise.status, "done");
});

test("an Understand session logs itself with its last exercise, and stays reopened", async () => {
  assert.equal((await app.get("/api/state")).data.progress.sessions["p0-s1"], undefined);
  const { data } = await answer("t-flag", "hello");
  assert.equal(data.progress.sessions["p0-s1"].auto, true);
  assert.equal(data.progress.sessions["p0-s1"].hours, 2);
  await app.post("reopen", { session: "p0-s1" });
  assert.equal((await app.get("/api/state")).data.progress.sessions["p0-s1"], undefined);
});

test("written answers are assessed, and a prediction is locked first", async () => {
  const miss = (await answer("t-text", "WRONG", "high")).data;
  assert.equal(miss.exercise.question, "follow?");
  assert.equal((await answer("t-text", "good")).data.exercise.status, "done");
  const locked = (await app.post("answer", { exercise: "t-predict", prediction: "it breaks" })).data.exercise;
  assert.equal(locked.reveal, "REVEAL-real");
  assert.equal((await answer("t-predict", "because")).data.exercise.status, "done");
});

test("a gap comes back after 3, 7, 21 and 60 days and closes after four reviews", async () => {
  const { data } = await app.post("gapAdd", { topic: "thing" });
  const gap = data.progress.gaps.at(-1);
  assert.equal((await app.post("review", { gap: gap.id, self: "good" })).status, 409); // not due yet
  const { writeFile } = await import("node:fs/promises");
  for (let i = 1; i <= 4; i++) {
    const p = await app.file("my/progress.json");
    p.gaps.find((g: any) => g.id === gap.id).reviewDue = "2020-01-01";
    await writeFile(app.root + "/my/progress.json", JSON.stringify(p));
    const r = (await app.post("review", { gap: gap.id, self: "good" })).data;
    assert.equal(r.resolved, i === 4);
  }
});

test("requests from elsewhere are refused", async () => {
  assert.equal((await app.raw("GET", "/api/state", undefined, { Host: "evil.example" })).status, 403);
  assert.equal((await app.raw("POST", "/api/pace", { pace: 2 }, { Origin: "http://evil.example" })).status, 403);
  assert.equal((await app.raw("POST", "/api/pace", "pace=2", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await app.post("pace", { pace: 99 })).status, 400);
  assert.equal((await app.post("constructor", {})).status, 404);
  for (const p of ["/../package.json", "/..%2fpackage.json", "/%2e%2e/package.json", "/../my/progress.json"]) assert.equal((await app.raw("GET", p)).status, 404, p);
  const page = await app.raw("GET", "/");
  assert.equal(page.status, 200);
  assert.match(page.headers["content-security-policy"], /default-src 'self'/);
});

test("overlapping writes all survive", async () => {
  const before = (await app.get("/api/state")).data.progress.flagsFound ?? 0;
  await Promise.all(Array.from({ length: 25 }, () => app.post("flagFound")));
  assert.equal((await app.get("/api/state")).data.progress.flagsFound, before + 25);
});
