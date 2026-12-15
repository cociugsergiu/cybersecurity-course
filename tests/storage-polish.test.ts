// Storage that holds up: courses are made whole or not at all, reading never writes, and a hand-edited or broken file
// gives a clear message instead of a crash or a lost file.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { REPO, start, type App } from "./helpers.ts";
import { config } from "../core/config.ts";
import { day, localDay, ymd } from "../core/domain/dates.ts";
import { check, CHECKED_TYPES, NO_CONFIDENCE, type Exercise } from "../core/domain/exercises.ts";
import { advanceReview, REVIEW_STEPS, restartReview } from "../core/domain/progress.ts";
import { readCourseState } from "../core/domain/state.ts";
import { loadCourse, loadLessons } from "../core/domain/course.ts";
import { AppError } from "../core/errors.ts";
import { loadJson, readJson } from "../core/storage/files.ts";
import { coursesDir, createSpace, describe, listSpaces } from "../core/storage/library.ts";
import { exportCourse, importCourse } from "../core/storage/transfer.ts";
import { inside } from "../core/paths.ts";
import { workSubmit } from "../core/lessons/work.ts";

let root = "";
let app: App;
before(async () => { root = await mkdtemp(path.join(os.tmpdir(), "storage-polish-")); app = await start(); });
after(async () => { await rm(root, { recursive: true, force: true }); await app.stop(); });

let n = 0;
const lib = () => { const d = path.join(root, `lib${++n}`); return { packDir: path.join(d, "pack"), dataDir: path.join(d, "data") }; };
const fixture = async () => JSON.parse(await readFile(path.join(REPO, "tests/fixtures/course/course.json"), "utf8"));
const backup = (files: Record<string, string>) => ({ format: "course-studio-course", version: 1, kind: "backup", files });
const refused = (p: Promise<unknown>, status: number, why: RegExp) => assert.rejects(p, (err: any) => err instanceof AppError && err.status === status && why.test(err.message));

test("a course that fails while it is made leaves nothing in the library", async () => {
  const l = lib();
  await assert.rejects(createSpace(l, "Half made", async (s) => {
    await mkdir(s.packDir, { recursive: true });
    await writeFile(path.join(s.packDir, "course.json"), JSON.stringify(await fixture()));
    throw new Error("disk full");
  }), /disk full/);
  assert.deepEqual(await readdir(coursesDir(l)), []); // not even the hidden folder it was built in
  assert.deepEqual((await listSpaces(l)).map((s) => s.id), []);
});

test("two courses with the same title made at once get folders of their own", async () => {
  const l = lib(), plan = JSON.stringify(await fixture());
  const make = (mark: string) => createSpace(l, "Same Title", async (s) => {
    await mkdir(s.packDir, { recursive: true });
    await writeFile(path.join(s.packDir, "course.json"), plan);
    await new Promise((r) => setTimeout(r, 20)); // both are being built at the same time
    await writeFile(path.join(s.dataDir, "mark.json"), JSON.stringify({ mark }));
  });
  const [a, b] = await Promise.all([make("a"), make("b")]);
  assert.notEqual(a.id, b.id);
  assert.deepEqual([a.id, b.id].sort(), ["same-title", "same-title-2"]);
  assert.equal(JSON.parse(await readFile(path.join(a.dataDir, "mark.json"), "utf8")).mark, "a");
  assert.equal(JSON.parse(await readFile(path.join(b.dataDir, "mark.json"), "utf8")).mark, "b");
  // Two imports of one file at the same time never merge either.
  const file = backup({ "pack/course.json": plan, "data/progress.json": "{}" });
  const [x, y] = await Promise.all([importCourse(l, file), importCourse(l, file)]);
  assert.notEqual(x.id, y.id);
  assert.ok(!(await readdir(coursesDir(l))).some((d) => d.startsWith(".")));
});

test("an imported backup's written sessions must be real sessions with plain lesson paths", async () => {
  const l = lib(), plan = JSON.stringify(await fixture());
  const withWritten = (written: unknown) => backup({ "pack/course.json": plan, "data/written/written.json": JSON.stringify(written) });
  for (const [written, why] of [
    [{ sessions: { "p9-s1": { kind: "understand", title: "x", lesson: "lessons/p9-s1.md" } } }, /not a session of this course/],
    [{ sessions: { "p0-s3": { kind: "understand", title: "x", lesson: "../../../progress.md" } } }, /plain path/],
    [{ sessions: { "p0-s3": { kind: "understand", title: "x", lesson: "/etc/passwd.md" } } }, /plain path/],
    [{ sessions: { "p0-s3": { kind: "understand", title: "x", lesson: "lessons/x.json" } } }, /plain path/],
    [{ sessions: { "p0-s3": "not an entry" } }, /must be an object/],
    [{ sessions: ["p0-s3"] }, /sessions must be an object/],
    [["p0-s3"], /must hold an object/],
  ] as [unknown, RegExp][]) await refused(importCourse(l, withWritten(written)), 400, why);
  assert.deepEqual((await listSpaces(l)).map((s) => s.id), []); // nothing was made
  const ok = await importCourse(l, backup({ "pack/course.json": plan, "data/written/written.json": JSON.stringify({ version: 1, sessions: { "p0-s3": { kind: "understand", title: "Written", lesson: "lessons/p0-s3.md" } } }), "data/written/lessons/p0-s3.md": "# Written\n" }));
  assert.equal(ok.title, "Fixture course");
});

test("course files with upper-case extensions survive an export and an import", async () => {
  const l = lib(), plan = JSON.stringify(await fixture());
  const { id } = await importCourse(l, backup({ "pack/course.json": plan, "pack/NOTES.MD": "# Notes\n", "pack/extra/data.JSON": "{}",
    "data/written/written.json": JSON.stringify({ version: 1, sessions: { "p0-s3": { kind: "understand", title: "Written", lesson: "lessons/P0-S3.MD" } } }), "data/written/lessons/P0-S3.MD": "# Written\n" }));
  const s = (await listSpaces(l)).find((x) => x.id === id)!;
  const out = await exportCourse(s, "backup");
  for (const f of ["pack/NOTES.MD", "pack/extra/data.JSON", "data/written/lessons/P0-S3.MD"]) assert.ok(f in out.files, f);
  const again = await importCourse(l, out);
  assert.notEqual(again.id, id);
  assert.equal(inside("/c", "a/B.MD"), path.resolve("/c/a/B.MD"));
  assert.throws(() => inside("/c", "a/b.exe"), /outside its folder/);
});

test("a written session put in by hand that points outside its folder is still never read", async () => {
  const l = lib(), plan = JSON.stringify(await fixture());
  const { id } = await importCourse(l, backup({ "pack/course.json": plan, "data/profile.md": "SECRET-PROFILE-TEXT" }));
  const s = (await listSpaces(l)).find((x) => x.id === id)!;
  await mkdir(path.join(s.dataDir, "written"), { recursive: true });
  await writeFile(path.join(s.dataDir, "written/written.json"), JSON.stringify({ version: 1, sessions: { "p0-s3": { kind: "build", title: "Build it", lesson: "../profile.md", criteria: ["Does it"] } } }));
  const course = await loadCourse(s);
  assert.ok(!(await loadLessons(s, course)).some((x) => x.session === "p0-s3"));
  const prompts: string[] = [];
  const ai: any = { ask: async (a: any) => { prompts.push(a.prompt); throw new Error("not reached"); }, status: async () => ({}) };
  await refused(workSubmit(s, { session: "p0-s3", text: "Here is my work, written down in full." }, ai), 400, /path/);
  assert.ok(!prompts.some((p) => p.includes("SECRET-PROFILE-TEXT")));
});

test("a course whose plan is broken is listed as broken, with the reason", async () => {
  const l = lib(), good = await fixture();
  const put = async (id: string, text: string) => { const d = path.join(coursesDir(l), id, "pack"); await mkdir(d, { recursive: true }); await writeFile(path.join(d, "course.json"), text); };
  await put("good", JSON.stringify(good));
  await put("bad-json", "{ not json");
  await put("bad-plan", JSON.stringify({ ...good, title: "Bad plan", phases: [{ id: "../x", sessions: 1 }] }));
  const all = Object.fromEntries(await Promise.all((await listSpaces(l)).map(async (s) => [s.id, await describe(s)] as const)));
  assert.equal(all.good.broken, undefined);
  assert.equal(all.good.sessions, 3);
  assert.match(all["bad-json"].broken, /not valid JSON/);
  assert.equal(all["bad-plan"].title, "Bad plan");
  assert.match(all["bad-plan"].broken, /phase id/);
  assert.equal(all["bad-plan"].sessions, 0);
});

test("reading a file never creates it, and a file of the wrong shape is refused by name", async () => {
  const dir = path.join(root, "files"), file = path.join(dir, "progress.json");
  const empty = () => ({ version: 1, sessions: {}, gaps: [] as unknown[], startDate: "2026-01-01" });
  assert.deepEqual(await loadJson(file, empty), empty());
  assert.equal(existsSync(file), false);
  await mkdir(dir, { recursive: true });
  for (const [text, why] of [["{ not json", /not valid JSON/], ["[1, 2]", /must hold a JSON object/], ['{"gaps": "oops"}', /"gaps" must be a list/], ['{"sessions": []}', /"sessions" must be an object/]] as [string, RegExp][]) {
    await writeFile(file, text);
    await refused(loadJson(file, empty), 500, why);
    assert.equal(await readFile(file, "utf8"), text); // left as it was, for the learner to fix
  }
  await writeFile(file, '{"gaps": null, "startDate": "2025-05-05"}');
  assert.deepEqual(await loadJson(file, empty), { ...empty(), gaps: [], startDate: "2025-05-05" }); // null counts as empty
  await writeFile(file, "{ broken");
  await refused(readJson(file), 500, /files\/progress\.json is not valid JSON/);
});

test("the state of a course is read without writing anything", async () => {
  const l = lib(), plan = await fixture();
  const s = await createSpace(l, "Pure", async (s) => {
    await cp(path.join(REPO, "tests/fixtures/course/lessons"), path.join(s.packDir, "lessons"), { recursive: true });
    await writeFile(path.join(s.packDir, "course.json"), JSON.stringify(plan));
  });
  const course = await loadCourse(s), lessons = await loadLessons(s, course);
  assert.ok(lessons.length > 0);
  const { progress, answers, bonus } = await readCourseState(s, course, lessons);
  assert.deepEqual(progress.sessions, {});
  assert.deepEqual(answers.exercises, {});
  assert.deepEqual(bonus.labs, []);
  assert.deepEqual((await readdir(s.dataDir)).sort(), ["pack"]);
});

test("a number answer of 0 still allows for rounding, and reviews move through the configured steps", () => {
  const zero = { id: "z", type: "number", answer: 0 } as Exercise;
  assert.equal(check(zero, 0).verdict, "correct");
  assert.equal(check(zero, 1e-9).verdict, "correct");
  assert.equal(check(zero, -1e-9).verdict, "correct");
  assert.equal(check(zero, 0.01).verdict, "incorrect");
  assert.equal(check({ id: "h", type: "number", answer: 100 } as Exercise, 101).verdict, "correct");
  assert.equal(check({ id: "h", type: "number", answer: 100 } as Exercise, 103).verdict, "incorrect");

  assert.deepEqual(REVIEW_STEPS, config.review.steps);
  const gap = restartReview({ id: "g", topic: "t" });
  assert.equal(gap.reviewDue, day(REVIEW_STEPS[0]));
  for (let i = 1; i < REVIEW_STEPS.length; i++) { advanceReview(gap, true); assert.equal(gap.reviewDue, day(REVIEW_STEPS[i])); assert.equal(gap.resolved, null); }
  advanceReview(gap, true);
  assert.ok(gap.resolved);
  const again = advanceReview(restartReview({ id: "h", topic: "t", streak: 2 }), false);
  assert.deepEqual([again.streak, again.reviewDue], [0, day(1)]);

  assert.equal(ymd(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(day(-7, new Date(2026, 2, 3, 12)), "2026-02-24");
  assert.equal(localDay(new Date(2026, 2, 10, 23, 30).toISOString()), "2026-03-10");
  assert.ok(!CHECKED_TYPES.some((t) => NO_CONFIDENCE.has(t)));
});

// ---------- through the running app ----------

const mine = (f: string) => path.join(app.root, "my", f);

test("looking at pages writes nothing: warm-up, chat and boss fights only save on a change", async () => {
  for (const u of ["/api/state", "/api/warmup", "/api/chat", "/api/boss?phase=p0", "/api/lessonJob"]) assert.equal((await app.get(u)).status, 200, u);
  for (const f of ["chat.json", "boss.json", "bonus.json", "answers.json", "progress.json"]) assert.equal(existsSync(mine(f)), false, f);

  assert.equal((await app.post("answer", { exercise: "t-choice", answer: [1], confidence: "medium" })).status, 200);
  const before = await readFile(mine("progress.json"), "utf8");
  const first = (await app.get("/api/warmup")).data;
  assert.ok(first.ids.includes("t-choice"));
  assert.deepEqual((await app.get("/api/warmup")).data.ids, first.ids); // the same files give the same set
  await app.get("/api/chat");
  await app.get("/api/boss?phase=p0");
  assert.equal(await readFile(mine("progress.json"), "utf8"), before);
  assert.equal(existsSync(mine("chat.json")), false);
  assert.equal(existsSync(mine("boss.json")), false);

  // The first warm-up answer keeps today's set.
  assert.equal((await app.post("warmupAnswer", { exercise: "t-choice", answer: [1] })).status, 200);
  assert.deepEqual((await app.file("my/progress.json")).warmup.today.ids, first.ids);
});

test("a hand-edited progress.json that is broken gives a clear error, keeps the server up and is never replaced", async () => {
  await app.post("pace", { pace: 3 });
  const good = await readFile(mine("progress.json"), "utf8");
  for (const [text, why] of [["{ this is not json", /progress\.json is not valid JSON/], ['{"version": 1, "gaps": "none"}', /"gaps" must be a list/], ["[]", /must hold a JSON object/]] as [string, RegExp][]) {
    await writeFile(mine("progress.json"), text);
    const state = await app.raw("GET", "/api/state");
    assert.equal(state.status, 500, text);
    assert.match(JSON.parse(state.text).error, why);
    const change = await app.post("pace", { pace: 2 });
    assert.equal(change.status, 500);
    assert.match(change.data.error, why);
    assert.equal((await app.get("/api/warmup")).status, 500);
    assert.equal(await readFile(mine("progress.json"), "utf8"), text); // nothing overwrote it
    assert.equal((await app.get("/api/app")).status, 200); // the rest of the app still answers
  }
  await writeFile(mine("progress.json"), good);
  assert.equal((await app.get("/api/state")).data.progress.plannedPace, 3); // fixed by hand: all there again
});

test("a broken settings.json or course file gives a clear error and is left for the learner to fix", async () => {
  await app.post("settings", { economy: false });
  const settings = await readFile(mine("settings.json"), "utf8");
  await writeFile(mine("settings.json"), "{ economy: nope");
  const info = await app.raw("GET", "/api/app");
  assert.equal(info.status, 500);
  assert.match(JSON.parse(info.text).error, /settings\.json is not valid JSON/);
  assert.equal((await app.post("settings", { economy: true })).status, 500);
  assert.equal(await readFile(mine("settings.json"), "utf8"), "{ economy: nope");
  await writeFile(mine("settings.json"), settings);
  assert.equal((await app.get("/api/app")).data.settings.economy, false);

  const answers = await readFile(mine("answers.json"), "utf8");
  await writeFile(mine("answers.json"), '{"exercises": "gone"}');
  const lesson = await app.raw("GET", "/api/lesson?session=p0-s1");
  assert.equal(lesson.status, 500);
  assert.match(JSON.parse(lesson.text).error, /answers\.json.*"exercises" must be an object/);
  await writeFile(mine("answers.json"), answers);

  const plan = path.join(app.root, "course/course.json"), text = await readFile(plan, "utf8");
  await writeFile(plan, "{ half a plan");
  const state = await app.raw("GET", "/api/state");
  assert.equal(state.status, 500);
  assert.match(JSON.parse(state.text).error, /course\.json is not valid JSON/);
  const listed = (await app.raw("GET", "/api/app"));
  assert.equal(listed.status, 200);
  assert.match(JSON.parse(listed.text).courses.find((c: any) => c.id === "main").broken, /not valid JSON/);
  await writeFile(plan, text);
  assert.equal((await app.get("/api/state")).status, 200);
});
