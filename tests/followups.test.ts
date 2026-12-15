// Follow-ups that cross files: the budget sees requests already running, and a backup carries finished sessions as done.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { REPO } from "./helpers.ts";
import { listSpaces } from "../core/storage/library.ts";
import { exportCourse, importCourse } from "../core/storage/transfer.ts";

let root = "";
before(async () => { root = await mkdtemp(path.join(os.tmpdir(), "followups-")); });
after(() => rm(root, { recursive: true, force: true }));

test("two AI requests started together cannot both slip under the budget", async () => {
  // In-process, so two requests of one kind can run at once (the chat route takes one at a time).
  process.env.COURSE_CLAUDE_BIN = path.join(REPO, "tests/fixtures/fake-claude");
  const { createApp } = await import("../core/app.ts");
  const a = createApp({ packDir: path.join(REPO, "tests/fixtures/course"), dataDir: path.join(root, "budget") });
  await a.settings.change({ engine: "claude", claudeCommand: true, monthlyBudget: 0.01 }); // the stand-in reports $0.01 a request
  const schema = { type: "object", properties: { reply: { type: "string" }, gap: { type: "string" } }, required: ["reply", "gap"], additionalProperties: false };
  const ask = () => a.ai.ask({ purpose: "chat", system: "s", prompt: "hello", schema } as any).then(() => "ok", (err) => String(err?.message));
  const both = await Promise.all([ask(), ask()]);
  assert.equal(both.filter((r) => r === "ok").length, 1, both.join(" | "));
  assert.match(both.find((r) => r !== "ok")!, /budget/);
  assert.equal((await a.settings.budget()).spent, 0.01); // only one request reached the engine
});

test("a backup lists a session whose exercises are all finished as done, and exporting writes nothing", async () => {
  const lib = { packDir: path.join(root, "pack"), dataDir: path.join(root, "data") };
  const plan = await readFile(path.join(REPO, "tests/fixtures/course/course.json"), "utf8");
  const lesson = await readFile(path.join(REPO, "tests/fixtures/course/lessons/00-basics/02-second.md"), "utf8");
  const correct = { attempts: [{ verdict: "correct", answer: "x" }] };
  const answers = { exercises: { "t-text": correct, "t-predict": correct, "t-speak": correct } };
  const { id } = await importCourse(lib, { format: "course-studio-course", version: 1, kind: "backup", files: {
    "pack/course.json": plan, "pack/lessons/00-basics/02-second.md": lesson,
    "data/progress.json": JSON.stringify({ sessions: {} }), "data/answers.json": JSON.stringify(answers),
  } });
  const s = (await listSpaces(lib)).find((x) => x.id === id)!;
  const onDisk = await readFile(path.join(s.dataDir, "progress.json"), "utf8");
  const out = await exportCourse(s, "backup");
  assert.ok(JSON.parse(out.files["data/progress.json"]).sessions["p0-s2"]?.auto);
  assert.equal(await readFile(path.join(s.dataDir, "progress.json"), "utf8"), onDisk);
  // A plain course export carries nothing personal, finished or not.
  assert.ok(!("data/progress.json" in (await exportCourse(s, "course")).files));
});
