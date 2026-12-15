// The API engine against recorded replies.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { REPO, start } from "./helpers.ts";
import { reply } from "./fixtures/replies.js";

const sse = (events: any[]) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
const message = (blocks: any[], stop = "end_turn") => sse([
  { type: "message_start", message: { usage: { input_tokens: 100, output_tokens: 1 } } }, { type: "ping" },
  ...blocks.flatMap((b, index) => [{ type: "content_block_start", index, content_block: b.type === "text" ? { type: "text", text: "" } : b },
    ...(b.type === "text" ? b.text.match(/[\s\S]{1,40}/g).map((text: string) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text } })) : []), { type: "content_block_stop", index }]),
  { type: "message_delta", delta: { stop_reason: stop }, usage: { output_tokens: 50, server_tool_use: { web_search_requests: 1 } } }, { type: "message_stop" },
]);

async function recorded(answer: (body: any, n: number) => { status?: number; text: string }) {
  const seen: { headers: any; body: any }[] = [];
  const server = createServer((req, res) => { let t = ""; req.on("data", (c) => (t += c)).on("end", () => { const body = JSON.parse(t); seen.push({ headers: req.headers, body }); const a = answer(body, seen.length); res.writeHead(a.status ?? 200, { "content-type": "text/event-stream" }); res.end(a.text); }); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return { seen, url: `http://127.0.0.1:${(server.address() as any).port}`, close: () => server.close() };
}
const write = (app: any, a = "an answer") => app.post("answer", { exercise: "t-text", answer: a, confidence: "medium" });
const KEY = "sk-test-KEY-VALUE";

test("the API engine sends the key only in its header and reads streamed replies", async () => {
  const api = await recorded((b) => ({ text: message([{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: JSON.stringify(reply(b.output_config.format.schema, b.messages[0].content, b.system)) }]) }));
  const app = await start({ ANTHROPIC_API_KEY: KEY, COURSE_API_URL: api.url });
  try {
    assert.equal((await app.get("/api/state")).data.app.ai.engine, "api");
    assert.equal((await write(app)).data.exercise.attempts[0].verdict, "correct");
    assert.equal(api.seen[0].headers["x-api-key"], KEY);
    assert.doesNotMatch(JSON.stringify(api.seen[0].body), /KEY-VALUE/);
    assert.equal(api.seen[0].body.output_config.format.schema.additionalProperties, false);
    assert.doesNotMatch((await app.raw("GET", "/api/state")).text, /KEY-VALUE/);
    for (const f of await readdir(path.join(app.root, "my"))) assert.doesNotMatch(await readFile(path.join(app.root, "my", f), "utf8"), /KEY-VALUE/);
    assert.ok((await app.get("/api/state")).data.app.usage.cost > 0);
  } finally { await app.stop(); api.close(); }
});

test("API failures are explained, and the answer is kept", async () => {
  const cases: [any, RegExp][] = [
    [{ status: 401, text: JSON.stringify({ error: { message: "bad" } }) }, /key was not accepted/], [{ status: 429, text: "{}" }, /limit was reached/], [{ status: 529, text: "oops" }, /busy/],
    [{ text: message([], "refusal") }, /declined/], [{ text: message([{ type: "text", text: "{" }], "max_tokens") }, /too long/], [{ text: message([{ type: "text", text: "no json" }]) }, /expected form/],
    [{ text: sse([{ type: "message_start", message: {} }]) }, /cut off/],
  ];
  let at = 0;
  const api = await recorded(() => cases[at][0]);
  const app = await start({ ANTHROPIC_API_KEY: KEY, COURSE_API_URL: api.url });
  try {
    for (; at < cases.length; at++) {
      const a = (await write(app)).data.exercise.attempts;
      assert.equal(a.length, 1);
      assert.equal(a[0].verdict, "pending");
      assert.match(a[0].feedback, cases[at][1]);
    }
  } finally { await app.stop(); api.close(); }
  const offline = await start({ ANTHROPIC_API_KEY: KEY, COURSE_API_URL: api.url }); // nobody answers there any more
  try { assert.match((await write(offline)).data.exercise.attempts[0].feedback, /could not be reached/); } finally { await offline.stop(); }
});

test("a search that pauses is continued, and unseen sources are dropped", async () => {
  const hit = { type: "web_search_tool_result", tool_use_id: "s", content: [{ type: "web_search_result", url: "https://seen.example/x" }] };
  const api = await recorded((b, n) => {
    if (b.tools) return { text: message(b.messages.length === 1 ? [{ type: "server_tool_use", id: "s", name: "web_search", input: {} }, hit] : [{ type: "text", text: "notes" }], b.messages.length === 1 ? "pause_turn" : "end_turn") };
    return { text: message([{ type: "text", text: JSON.stringify(reply(b.output_config.format.schema, b.messages[0].content + " NOASK", b.system)) }]) };
  });
  const app = await start({ ANTHROPIC_API_KEY: KEY, COURSE_API_URL: api.url });
  try {
    const { id } = (await app.post("draftCreate", { background: "I am a gardener with time", goal: "piano", reason: "joy", level: "new", target: "fun", approach: "doing", hours: 3 })).data;
    let d: any;
    for (let i = 0; i < 200; i++) { d = (await app.get("/api/draft?id=" + id)).data; if (d.status !== "running") break; await new Promise((r) => setTimeout(r, 50)); }
    assert.equal(d.status, "ready", d.error);
    assert.deepEqual(d.sources, []); // example.org was never opened; only seen.example was
    assert.ok(api.seen.some((s) => s.body.messages.length === 2 && s.body.messages[1].role === "assistant"));
    // Light steps go to the fast model, the plan and its reviews to the strong one; every request asks for caching.
    const models = new Set(api.seen.map((s) => s.body.model));
    assert.deepEqual([...models].sort(), ["claude-opus-5-5", "claude-sonnet-5-5"]);
    assert.ok(api.seen.every((s) => s.body.cache_control?.type === "ephemeral"));
    assert.ok(api.seen.some((s) => s.body.model === "claude-opus-5-5" && /reviewer|review/i.test(s.body.system)));
    // Economy off: everything goes to the strong model. The estimate is there for each course size, smallest first.
    const info = (await app.post("settings", { economy: false })).data;
    assert.equal(info.settings.economy, false);
    assert.equal(info.planCost.length, 4);
    assert.ok(info.planCost[0] <= info.planCost[3]);
  } finally { await app.stop(); api.close(); }
});
