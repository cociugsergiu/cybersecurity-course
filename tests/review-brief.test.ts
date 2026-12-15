// A review card shows the question a gap came from and the points it is judged on, and hides them while the
// exercise is still open in its lesson.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dueBriefs, reviewBrief } from "../core/domain/review-brief.ts";

const written = { id: "w1", type: "explain", title: "Mindset", prompt: "How does a tester look at a feature?", rubric: ["Checks expected inputs", "Asks what else it can be made to do"], explanation: "" };
const choice = { id: "c1", type: "choice", title: "Pick", prompt: "Which header blocks injected scripts?", options: ["a", "b"], answer: 0, explanation: "" };
const lessons: any[] = [{ session: "p0-s1", title: "The security mindset", kind: "understand", checkpoint: false, markdown: "", exercises: [written, choice] }];
const done = (id: string) => ({ exercises: { [id]: { attempts: [{ verdict: "correct" }], hints: 0 } } }) as any; // only what the brief reads

test("a finished written exercise gives its question and rubric", () => {
  const b = reviewBrief({ id: "g", topic: "Mindset", source: "w1" }, lessons, done("w1"));
  assert.equal(b.question, written.prompt);
  assert.equal(b.lesson, "The security mindset");
  assert.deepEqual(b.checks, written.rubric);
});

test("an exercise without a rubric still lists what the answer is judged on", () => {
  const b = reviewBrief({ id: "g", topic: "Security headers", source: "c1" }, lessons, done("c1"));
  assert.equal(b.question, choice.prompt);
  assert.equal(b.checks.length, 2);
  assert.match(b.checks[0], /Security headers/);
});

test("a gap without an exercise asks about its topic", () => {
  const b = reviewBrief({ id: "g", topic: "Salting", source: "self" }, lessons, { exercises: {} } as any);
  assert.match(b.question, /Salting/);
  assert.equal(b.session, "");
  assert.ok(b.checks.length);
});

test("only due gaps get a brief, and an open exercise keeps its points hidden", () => {
  const progress = { gaps: [
    { id: "g1", topic: "Mindset", source: "w1", reviewDue: "2026-01-01" },
    { id: "g2", topic: "Later", source: "w1", reviewDue: "2099-01-01" },
    { id: "g3", topic: "Old", source: "w1", reviewDue: "2026-01-01", resolved: "2026-02-01" },
  ] };
  const briefs = dueBriefs(progress as any, lessons, { exercises: {} } as any, "2026-12-15");
  assert.deepEqual(Object.keys(briefs), ["g1"]);
  assert.equal(briefs.g1.open, true);
  assert.deepEqual(briefs.g1.checks, []);
});
