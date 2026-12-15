// Defaults that spend nothing unasked, and optional parts switched on and off in exactly one place.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { REPO, start, type App } from "./helpers.ts";
import { DEFAULT_BUDGET, DEFAULT_PREPARE_AHEAD, settingsStore } from "../core/storage/settings.ts";
import { FEATURE_OF } from "../server/routes.ts";
import { appGet } from "../server/routes/app.ts";
import { courseGet } from "../server/routes/course.ts";

test("writing the next lesson ahead is off for a new install, and only a saved true turns it on", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "defaults-"));
  try {
    assert.equal(DEFAULT_PREPARE_AHEAD, false);
    const store = settingsStore(dir, { claudeCommand: true });
    assert.equal((await store.read()).prepareAhead, false, "a new install");
    assert.equal((await store.read()).monthlyBudget, DEFAULT_BUDGET, "the budget default is unchanged");
    // An older install whose file never held the flag (the AI count saves only the budget) now has it off.
    await writeFile(path.join(dir, "settings.json"), JSON.stringify({ monthlyBudget: 5 }));
    assert.equal((await store.read()).prepareAhead, false);
    // A hand-edited value that is not true or false does not switch it on.
    await writeFile(path.join(dir, "settings.json"), JSON.stringify({ prepareAhead: "yes" }));
    assert.equal((await store.read()).prepareAhead, false);
    // An older install's file holds true without the learner choosing it: every save, opening a course included, wrote
    // the old implicit default. Without the mark of a choice made in Settings it reads as off, and stays off on later saves.
    await writeFile(path.join(dir, "settings.json"), JSON.stringify({ activeCourse: "x", prepareAhead: true }));
    assert.equal((await store.read()).prepareAhead, false);
    await store.change({ activeCourse: "y" });
    assert.equal((await store.read()).prepareAhead, false, "opening a course is not a choice");
    // A choice made in Settings is kept, either way, and other saves leave it alone.
    await writeFile(path.join(dir, "settings.json"), JSON.stringify({ prepareAhead: true, prepareAheadChosen: true }));
    assert.equal((await store.read()).prepareAhead, true);
    await store.change({ activeCourse: "z" });
    assert.equal((await store.read()).prepareAhead, true);
    await store.change({ prepareAhead: false });
    assert.equal((await store.read()).prepareAhead, false);
    await store.change({ prepareAhead: true });
    assert.equal((await store.read()).prepareAhead, true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

let app: App;
before(async () => { app = await start(); });
after(() => app.stop());

test("a new install over HTTP reports writing ahead off, and writes nothing ahead", async () => {
  const state = (await app.get("/api/state")).data;
  assert.equal(state.app.settings.prepareAhead, false);
  await app.post("session", { session: "p0-s1", hours: 1 });
  for (let i = 0; i < 600; i++) { const j = (await app.get("/api/lessonJob")).data; if (!j.running && !j.checking) break; await new Promise((r) => setTimeout(r, 25)); }
  const written = await app.file("my/written/written.json").catch(() => ({ sessions: {} }));
  assert.deepEqual(Object.keys(written.sessions), []);
});

test("with every optional part switched off, each of its actions answers 404 Unknown action, and other actions still work", async () => {
  const file = path.join(app.root, "core/config.ts");
  const src = await readFile(file, "utf8");
  const off = src.replace(/enabled: true/g, "enabled: false");
  assert.notEqual(off, src);
  await writeFile(file, off);
  await app.restart();
  const features = (await app.get("/api/state")).data.app.features;
  assert.ok(Object.values(features).every((v) => v === false), "every part reports off");
  const gets = new Set([...Object.keys(courseGet), ...Object.keys(appGet)]);
  for (const name of Object.keys(FEATURE_OF)) {
    const r = gets.has(name) ? await app.get(`/api/${name}`) : await app.post(name, {});
    assert.deepEqual(r, { status: 404, data: { error: "Unknown action" } }, name);
  }
  assert.equal((await app.get("/api/state")).status, 200);
});

test("no core module checks a feature switch itself: the route table is the one place that turns actions off", async () => {
  const files: string[] = [];
  const walk = async (d: string) => { for (const e of await readdir(d, { withFileTypes: true })) e.isDirectory() ? await walk(path.join(d, e.name)) : e.name.endsWith(".ts") && files.push(path.join(d, e.name)); };
  await walk(path.join(REPO, "core"));
  // Only app-info.ts reads a switch, apart from two uses that decide what is shown or counted, not whether an action runs.
  // Code that must check without a route asks featureOn() from app-info.ts, so that call is allowed anywhere.
  const allowed: Record<string, RegExp[]> = {
    "core/app-info.ts": [/config\.\w+\.enabled/, /features\(\)/],
    "core/domain/exercises.ts": [/config\.disputes\.enabled/], // canDispute: whether the page offers a dispute
    "core/lessons/work.ts": [/config\.boss\.enabled/], // bossOk: whether a checkpoint needs its boss
  };
  for (const f of files) {
    const rel = path.relative(REPO, f).split(path.sep).join("/");
    let text = await readFile(f, "utf8");
    for (const ok of allowed[rel] ?? []) text = text.replace(new RegExp(ok.source, "g"), "");
    assert.doesNotMatch(text, /\.enabled\b|features\(\)|const on = \(\) =>/, `${rel} checks a feature switch itself`);
  }
  const routes = await readFile(path.join(REPO, "server/routes.ts"), "utf8");
  assert.match(routes, /featureOn\(part\)/);
});
