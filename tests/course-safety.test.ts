// Course files can come from someone else, so their structure decides nothing about where files go or how much work is done.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { REPO } from "./helpers.ts";
import { loadCourse } from "../core/domain/course.ts";
import { check, loadLesson } from "../core/domain/exercises.ts";
import { checkPlan, withDefaults } from "../core/domain/pack.ts";
import { keyLeak } from "../core/ai/leaks.ts";
import { inside } from "../core/paths.ts";
import { importCourse } from "../core/storage/transfer.ts";
import { AppError } from "../core/errors.ts";

let root = "";
before(async () => { root = await mkdtemp(path.join(os.tmpdir(), "course-safety-")); });
after(() => rm(root, { recursive: true, force: true }));

const lib = () => ({ packDir: path.join(root, "pack"), dataDir: path.join(root, "data") });
const fixture = async () => JSON.parse(await readFile(path.join(REPO, "tests/fixtures/course/course.json"), "utf8"));
const shared = (course: unknown) => ({ format: "course-studio-course", version: 1, kind: "course", files: { "pack/course.json": JSON.stringify(course) } });
const refused = async (course: unknown, why: RegExp) => {
  await assert.rejects(importCourse(lib(), shared(course)), (err: any) => err instanceof AppError && err.status === 400 && why.test(err.message));
};

test("an imported course with a phase id that leaves the folder is refused", async () => {
  const c = await fixture();
  c.phases[0].id = "../../../x";
  c.phases[0].plan = [];
  await refused(c, /phase id/);
  for (const id of ["P0", "a/b", "", "-p", "x".repeat(42)]) { c.phases[0].id = id; assert.throws(() => checkPlan(c), AppError, id); }
});

test("an imported course with a lesson path or session id that leaves the folder is refused", async () => {
  for (const lesson of ["../../../profile.md", "/etc/passwd.md", "lessons\\..\\x.md", "lessons/../../x.md", "lessons/.hidden.md", "lessons/x.json"]) {
    const c = await fixture();
    c.phases[0].plan[0].lesson = lesson;
    await refused(c, /lesson/);
  }
  const c = await fixture();
  c.phases[0].plan[0].id = "../x-s1";
  await refused(c, /session/);
  c.phases[0].plan[0].id = "p0-s9"; // not a session the phase has
  await refused(c, /session/);
});

test("a course with a huge or odd number of sessions is refused", async () => {
  for (const sessions of [1e9, 0, -1, 2.5, "3", 401]) {
    const c = await fixture();
    c.phases[0].sessions = sessions;
    c.phases[0].plan = [];
    await refused(c, /sessions/);
  }
});

test("the bundled course and the test course still load, and a valid import still works", async () => {
  const main = await loadCourse({ id: "main", packDir: path.join(REPO, "course"), dataDir: path.join(root, "empty") });
  assert.ok(main.phases.length > 1 && main.phases[0].plan?.length);
  checkPlan(await fixture());
  assert.ok((await importCourse(lib(), shared(await fixture()))).id);
});

test("the containment helper keeps paths inside their folder", () => {
  const dir = path.join(root, "written");
  assert.equal(inside(dir, "lessons/p0-s1.md"), path.join(dir, "lessons/p0-s1.md"));
  assert.equal(inside(dir, "drafts/p0-s1.json", [".json"]), path.join(dir, "drafts/p0-s1.json"));
  for (const bad of ["../x.md", "lessons/../../x.md", "/etc/x.md", path.join(root, "written/x.md"), "x.txt", "", "a\\b.md", null]) assert.throws(() => inside(dir, bad), AppError, String(bad));
  assert.throws(() => inside(dir, "x.json", [".md"]), AppError);
});

test("lessons outside the course are not read, and a bad exercise pattern or bug answer cannot hang or break a check", async () => {
  await assert.rejects(loadLesson(path.join(REPO, "tests/fixtures/course"), "../../package.json"));
  await assert.rejects(loadLesson(path.join(REPO, "tests/fixtures/course"), "../course.json.md"));
  const lesson = (ex: object) => writeFile(path.join(root, "l.md"), "# L\n\n```exercise\n" + JSON.stringify(ex) + "\n```\n");
  await lesson({ id: "b-1", type: "bug", prompt: "?", code: "a\nb", answer: ".*" });
  await assert.rejects(loadLesson(root, "l.md"), /line numbers/);
  await lesson({ id: "o-1", type: "output", prompt: "?", expect: [{ pattern: "(", message: "m" }] });
  await assert.rejects(loadLesson(root, "l.md"), /pattern/);
  await lesson({ id: "b-1", type: "bug", prompt: "?", code: "a\nb", answer: [1, 2] });
  assert.equal((await loadLesson(root, "l.md")).exercises.length, 1);
  const out: any = { id: "o-1", type: "output", expect: [{ pattern: "(", message: "bad" }] }; // only what the check reads
  assert.equal(check(out, "anything").verdict, "incorrect"); // a pattern that does not compile is never met, and never throws
  assert.equal(check({ ...out, expect: [{ pattern: "x".repeat(301), message: "long" }] }, "x".repeat(301)).verdict, "incorrect");
  assert.equal(check({ ...out, expect: [{ pattern: "^ok$", message: "m" }] }, "OK").verdict, "correct");
  assert.equal(keyLeak({ id: "b-1", type: "bug", answer: ".*" } as any, "line 3 is fine"), null); // a non-number is never made into a pattern
  assert.equal(keyLeak({ id: "b-1", type: "bug", answer: 3 } as any, "Look at line 3"), "the flawed line");
});

test("a shared course cannot mark its own sessions as written by the app", async () => {
  const c = await fixture();
  c.phases[0].plan[0].own = true;
  await refused(c, /must not say where its lesson is kept/);
  c.phases[0].plan[0].own = false;
  await refused(c, /must not say where its lesson is kept/);
});

test("a pattern outside the supported subset is refused, and a pattern that hangs a backtracking engine cannot slow a check", async () => {
  const lesson = (pattern: string) => writeFile(path.join(root, "p.md"), "# L\n\n```exercise\n" + JSON.stringify({ id: "o-2", type: "output", prompt: "?", expect: [{ pattern, message: "m" }] }) + "\n```\n");
  for (const bad of ["(?=x)", "(a)\\1", "(?<n>a)", "(?<!a)b", "(x{1000}){1000}"]) { await lesson(bad); await assert.rejects(loadLesson(root, "p.md"), /pattern/, bad); }
  for (const good of ["(^|\\n)[0-9a-f]{7,40} \\S", "[ ,]0(\\.0)?% packet loss", "\\(push\\)+", "(?:open|closed)+", "^(\\w+\\s?)*$", "(x+)+"]) { await lesson(good); assert.equal((await loadLesson(root, "p.md")).exercises.length, 1, good); }
  const sentence = "This is a perfectly ordinary answer, as you see it!";
  for (const pattern of ["^(\\w+\\s?)*$", "^(a|aa)*$", "^(\\w|\\w\\w)*$"]) {
    const t = Date.now();
    assert.equal(check({ id: "o-2", type: "output", expect: [{ pattern, message: "m" }] } as any, pattern.includes("a|") ? "a".repeat(5000) + "!" : sentence.repeat(100)).verdict, "incorrect");
    assert.ok(Date.now() - t < 50, `${pattern} took ${Date.now() - t} ms`);
  }
  assert.equal(check({ id: "o-2", type: "output", expect: [{ pattern: "packet loss", message: "m" }] } as any, "0% packet loss").verdict, "correct");
});

test("a backup whose written sessions point outside their folder is refused", async () => {
  const c = await fixture();
  const written = { version: 1, sessions: { "p0-s3": { kind: "build", title: "Build it", lesson: "../profile.md", criteria: ["Does it"] } } };
  const backup = { format: "course-studio-course", version: 1, kind: "backup", files: {
    "pack/course.json": JSON.stringify(c), "data/profile.md": "SECRET-PROFILE-TEXT", "data/written/written.json": JSON.stringify(written),
  } };
  await assert.rejects(importCourse(lib(), backup), (err: any) => err instanceof AppError && err.status === 400 && /plain path/.test(err.message));
});

test("a course file from before the one look still loads: its style and hue are ignored, its background lines kept", async () => {
  const c = withDefaults({ ...(await fixture()), theme: { style: "manuscript", hue: 40, texture: ["ink", 5, "x".repeat(61), "quill"] } });
  assert.equal("theme" in c, false);
  assert.deepEqual(c.texture, ["ink", "quill"]);
  assert.deepEqual(c.labels, { find: "flag", finds: "flags" });
  assert.deepEqual(withDefaults({ ...(await fixture()), texture: ["top"], theme: { texture: ["old"] } }).texture, ["top"]);
});
