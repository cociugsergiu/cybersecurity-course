// The claude command engine: what it may do on the web, and reading a reply that has text around its JSON.
import assert from "node:assert/strict";
import { test } from "node:test";
import { claudeArgs, jsonIn } from "../core/ai/claude-command.ts";
import * as stages from "../core/planner/stages.ts";
import { plan, reply } from "./fixtures/replies.js";

const ask = { system: "sys", schema: { type: "object", properties: {} } };
const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

test("a web request may search, never fetch a page, and runs without the person's own Claude Code setup", () => {
  const web = claudeArgs({ ...ask, web: true }, "claude-sonnet-5-5");
  assert.ok(!web.some((x) => /WebFetch/.test(x)));
  assert.equal(after(web, "--tools"), "WebSearch");
  assert.equal(after(web, "--allowedTools"), "WebSearch");
  assert.ok(web.includes("--safe-mode"));
  assert.equal(after(web, "--model"), "claude-sonnet-5-5");
  const plain = claudeArgs(ask, "");
  assert.equal(after(plain, "--tools"), "");
  assert.ok(plain.includes("--safe-mode") && !plain.includes("--allowedTools") && !plain.includes("--model"));
});

test("the JSON in a reply is found from the first { to the last }", () => {
  assert.equal(jsonIn('Here it is: {"a": {"b": 1}} hope that helps'), '{"a": {"b": 1}}');
  assert.equal(jsonIn('{"a":1}'), '{"a":1}');
  assert.equal(jsonIn("no json here"), "");
  assert.equal(jsonIn("only { opening"), "");
  assert.equal(jsonIn("} reversed {"), "");
  assert.equal(jsonIn(""), "");
  assert.deepEqual(JSON.parse(jsonIn('```json\n{"x":[1,2]}\n```')), { x: [1, 2] });
});

test("a long reply without a closing brace is read in linear time", () => {
  for (const evil of ["{" + "a".repeat(200_000), "{" + "{".repeat(200_000), "x".repeat(200_000), "}".repeat(100_000) + "{".repeat(100_000)]) {
    const t = performance.now();
    jsonIn(evil);
    assert.ok(performance.now() - t < 100, "took too long");
  }
});

// What a web-enabled step is given: the subject, never the learner's own words, even second-hand through other agents.
const learnerAbout = { goal: "Spanish", reason: "REASON-patients", level: "new", target: "basics", approach: "doing", hours: 4, background: "BACKGROUND-nurse", answers: [{ question: "What level?", answer: "ANSWER-beginner" }] };
const personal = /REASON-|BACKGROUND-|ANSWER-|TEACHING-/;
function recorder() {
  const asks: any[] = [];
  const ai = { ask: async (a: any) => { asks.push(a); return { data: reply(a.schema, a.prompt, a.system), seen: [], usage: {} }; } } as any;
  return { asks, call: { ai, about: learnerAbout, signal: new AbortController().signal } };
}

test("research and the field review never see the learner's background, reason or answers", async () => {
  const { asks, call } = recorder();
  const r = await stages.research(call);
  const before = { issues: [{ severity: "must", where: "p1", problem: "FIELD-outdated", fix: "update", role: "field" }, { severity: "must", where: "p2", problem: "TEACHING-as a nurse BACKGROUND-nurse", fix: "REASON-patients", role: "teaching" }] as stages.PlanIssue[], responses: [{ issue: 1, changed: true, answer: "updated" }, { issue: 2, changed: true, answer: "TEACHING-answer" }] };
  await stages.review(call, "field", plan(), r, before);
  await stages.review(call, "teaching", plan(), r, before);
  const [research, field, teaching] = asks;
  for (const a of [research, field]) { assert.equal(a.web, true); assert.doesNotMatch(a.prompt, personal); }
  assert.match(field.prompt, /^1\. \[must\] p1: FIELD-outdated/m); // its own side's issue, under its first-round number
  assert.ok(!teaching.web);
  assert.match(teaching.prompt, /BACKGROUND-nurse/); // the step that cannot search still tailors to the learner
  assert.match(teaching.prompt, /^2\. \[must\] p2: TEACHING-/m);
});

test("the field reviewer cannot judge issues it was not shown", async () => {
  const { call } = recorder();
  const ai = { ask: async () => ({ data: { verdict: "v", issues: [], earlier: [{ issue: 1, solved: true, note: "" }, { issue: 2, solved: false, note: "x" }], sources: [] }, seen: [], usage: {} }) } as any;
  const before = { issues: [{ severity: "must", where: "a", problem: "p", fix: "f", role: "field" }, { severity: "must", where: "b", problem: "q", fix: "g", role: "teaching" }] as stages.PlanIssue[], responses: [] };
  const out = await stages.review({ ...call, ai }, "field", plan(), { summary: "s", findings: [] }, before);
  assert.deepEqual(out.earlier.map((e: any) => e.issue), [1]);
});
