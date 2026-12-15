// What a contributor relies on: the app stays free of dependencies, the type check covers every part with strict
// settings, CI runs the same commands on every push, and the files that only tooling reads are never served.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { REPO } from "./helpers.ts";
import { restartReview } from "../core/domain/progress.ts";
import { AppError } from "../core/errors.ts";
import { createLessonDesk } from "../core/lessons/index.ts";
import { loadJson } from "../core/storage/files.ts";
import { sendFile } from "../server/static.ts";
import type { Progress } from "../core/types.ts";

const read = (file: string) => readFileSync(path.join(REPO, file), "utf8");
/** tsconfig files allow // comments; none of ours has "//" inside a string. */
const jsonc = (file: string) => JSON.parse(read(file).replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, ""));

test("the app has no dependencies, and one command runs the tests and the type check", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.engines.node, ">=24");
  assert.equal(pkg.scripts.test, "node --test tests/*.test.ts");
  assert.equal(pkg.scripts.typecheck, "node tools/typecheck/run.ts");
  assert.equal(pkg.scripts.check, "npm test && npm run typecheck");
});

test("the type checker is pinned to exact versions, and the lockfile agrees", () => {
  const tools = JSON.parse(read("tools/typecheck/package.json")), lock = JSON.parse(read("tools/typecheck/package-lock.json"));
  assert.deepEqual(Object.keys(tools.devDependencies).sort(), ["@types/node", "typescript"]);
  for (const [name, version] of Object.entries(tools.devDependencies) as [string, string][]) {
    assert.match(version, /^\d+\.\d+\.\d+$/, `${name} is pinned to one version`);
    assert.equal(lock.packages[`node_modules/${name}`].version, version, `${name} in the lockfile`);
    assert.match(lock.packages[`node_modules/${name}`].integrity, /^sha512-/);
  }
  assert.match(tools.devDependencies["@types/node"], /^24\./, "the Node types match the oldest Node the app supports");
});

test("every part is type-checked strictly, and the browser and Node globals stay apart", () => {
  const node = jsonc("tsconfig.json"), ui = jsonc("ui/tsconfig.json"), tests = jsonc("tests/tsconfig.json");
  for (const [name, o] of [["tsconfig.json", node.compilerOptions], ["ui/tsconfig.json", ui.compilerOptions]] as const) {
    for (const flag of ["strict", "noEmit", "erasableSyntaxOnly", "verbatimModuleSyntax"]) assert.equal(o[flag], true, `${name}: ${flag}`);
  }
  assert.deepEqual(node.include.sort(), ["core", "server", "tools/typecheck/run.ts"]);
  assert.ok(!node.compilerOptions.lib.some((l: string) => /dom/i.test(l)), "server and core cannot use document or window");
  assert.deepEqual(ui.compilerOptions.types, [], "the page cannot use Node's globals");
  assert.ok(ui.compilerOptions.lib.includes("dom"));
  assert.equal(tests.extends, "../tsconfig.json");
  assert.equal(tests.compilerOptions.strict, undefined, "tests inherit strict and may not turn it off");
  const run = read("tools/typecheck/run.ts");
  for (const project of ["tsconfig.json", "ui/tsconfig.json", "tests/tsconfig.json"]) assert.ok(run.includes(`"${project}"`), project);
});

test("no file uses TypeScript that Node cannot strip", () => {
  const files = (dir: string): string[] => readdirSync(path.join(REPO, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? (d.name === "node_modules" || d.name === "fixtures" ? [] : files(path.join(dir, d.name))) : d.name.endsWith(".ts") ? [path.join(dir, d.name)] : []);
  const all = ["core", "server", "ui", "tests", "tools"].flatMap(files);
  assert.ok(all.length > 50);
  for (const f of all) {
    const code = read(f);
    assert.doesNotMatch(code, /^\s*(export\s+)?(declare\s+)?(const\s+)?enum\s/m, `${f}: enum`);
    assert.doesNotMatch(code, /^\s*(export\s+)?namespace\s/m, `${f}: namespace`);
    assert.doesNotMatch(code, /constructor\([^)]*\b(public|private|protected|readonly)\s/, `${f}: parameter property`);
  }
});

test("CI runs the tests and the type check on Node 24 and the newest Node, with read-only access and no secrets", () => {
  const ci = read(".github/workflows/ci.yml").replace(/^#.*\n/gm, ""); // the steps, not the comments about them
  assert.match(ci, /^on:\n {2}push:\n {2}pull_request:/m);
  assert.match(ci, /^permissions:\n {2}contents: read$/m);
  assert.match(ci, /node: \["24", "latest"\]/);
  assert.match(ci, /- run: npm test\n/);
  assert.match(ci, /- run: npm run typecheck\n/);
  assert.doesNotMatch(ci, /secrets\.|npm run eval|npm install|npm ci/);
  const uses = [...ci.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
  assert.deepEqual(uses.map((u) => u.split("@")[0]), ["actions/checkout", "actions/setup-node"]);
  for (const u of uses) assert.match(u, /@v\d+$/, `${u} is pinned to a major version`);
});

test("the editor settings match the code: two spaces, LF, UTF-8, a final newline", () => {
  const ec = read(".editorconfig");
  for (const line of ["root = true", "charset = utf-8", "end_of_line = lf", "indent_style = space", "indent_size = 2", "insert_final_newline = true", "trim_trailing_whitespace = true"]) assert.ok(ec.includes(line), line);
  assert.match(ec, /\[\*\.md\]\ntrim_trailing_whitespace = false/);
});

test("the type check's settings and tools are never served to the page", async () => {
  const ui = path.join(REPO, "ui");
  for (const route of ["/tsconfig.json", "/../tsconfig.json", "/../tools/typecheck/run.ts", "/../tools/typecheck/run.js"]) {
    await assert.rejects(sendFile({} as never, route, ui), (err) => err instanceof AppError && err.status === 404, route);
  }
});

test("the typed loaders behave as before: missing lists are filled in, reviews restart, the lesson desk starts idle", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "contrib-"));
  try {
    await writeFile(path.join(dir, "progress.json"), JSON.stringify({ version: 1, gaps: null, flagsFound: 3 }));
    const empty = (): Progress => ({ version: 1, startDate: "2026-01-01", plannedPace: 3, sessions: {}, tasks: {}, exercises: {}, gaps: [], portfolio: [], checkpointsPassed: [] });
    const p = await loadJson(path.join(dir, "progress.json"), empty);
    assert.deepEqual(p.gaps, []); // null for a list counts as empty
    assert.equal(p.flagsFound, 3);
    assert.deepEqual(p.sessions, {});
    const fresh = await loadJson(path.join(dir, "missing.json"), empty);
    assert.deepEqual(fresh, empty());

    const gap = restartReview({ id: "g1", topic: "Salting", notes: "kept", resolved: "2026-01-01", streak: 3 });
    assert.deepEqual([gap.id, gap.topic, gap.notes, gap.streak, gap.resolved], ["g1", "Salting", "kept", 0, null]);
    assert.match(gap.reviewDue, /^\d{4}-\d{2}-\d{2}$/);

    const desk = createLessonDesk({ ask: async () => { throw new Error("not used"); }, status: async () => ({ ready: false, engine: null, reason: "" }) });
    assert.deepEqual(desk.status({ id: "x", packDir: dir, dataDir: dir }), { checking: false, running: null, error: null });
  } finally { await rm(dir, { recursive: true, force: true }); }
});
