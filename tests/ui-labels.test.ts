// Names and announcements of exercise fields: every answer box is named, the ↑/↓ buttons say which item they move,
// and only a small status line is live.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// The browser modules import each other as .js; here they are the .ts files. The speech module needs a browser, so a
// stand-in takes its place.
const hook = `
export async function resolve(spec, ctx, next) {
  if (spec.endsWith("/speech.js")) return { url: "data:text/javascript,export const canSpeak=()=>false;export const micButton=()=>'<button data-mic></button>';", shortCircuit: true };
  if (spec.startsWith(".") && spec.endsWith(".js") && ctx.parentURL?.includes("/ui/")) return next(spec.slice(0, -3) + ".ts", ctx);
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));

const { renderExercise, orderSay, resultSay, sameControl } = await import("../ui/components/exercise.ts");
const { exerciseSlot } = await import("../ui/components/markdown.ts");

const base = { id: "p1s1-a", title: "Ports & <services>", prompt: "Which port?", status: "todo", attempts: [], hints: [], hintCount: 0, draft: "" };
const ids = (html: string) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

/** Every textarea, input and select has a name, and every id it points at exists. */
function assertNamed(html: string) {
  const known = ids(html);
  for (const m of html.matchAll(/<(textarea|input|select)\b[^>]*>/g)) {
    const tag = m[0];
    if (/type="(radio|checkbox)"/.test(tag)) continue; // these sit inside their own <label>
    const by = /aria-labelledby="([^"]+)"/.exec(tag)?.[1];
    assert.ok(by || /aria-label="[^"]+"/.test(tag), `no name: ${tag}`);
    for (const ref of [by, /aria-describedby="([^"]+)"/.exec(tag)?.[1]].filter(Boolean).join(" ").split(" ").filter(Boolean)) assert.ok(known.has(ref), `missing #${ref} for ${tag}`);
    assert.ok(!/style=|\son[a-z]+=/.test(tag));
  }
}

test("every answer field of every exercise type is named, and points at ids that exist", () => {
  const kinds = [
    { type: "text" }, { type: "explain", isFollowUp: true, question: "Why?" }, { type: "speak" }, { type: "output" }, { type: "flag" },
    { type: "number", unit: "ms" }, { type: "predict" }, { type: "predict", prediction: "boom", reveal: "ok", question: "What now?" },
    { type: "classify", items: ["SSH", "HTTP"], categories: ["a", "b"] }, { type: "choice", options: ["x", "y"] }, { type: "bug", code: "a\nb" },
    { type: "order", items: [{ key: "a", text: "First" }, { key: "b", text: "Second" }] },
  ];
  for (const k of kinds) {
    const html = renderExercise({ ...base, ...k });
    assert.match(html, /<h3 id="ex-p1s1-a-title">Ports &amp; &lt;services&gt;<\/h3>/);
    assertNamed(html);
  }
});

test("classify selects are named by their item, and ↑/↓ by the item they move", () => {
  const classify = renderExercise({ ...base, type: "classify", items: ["SSH"], categories: ["remote"] });
  assert.match(classify, /<span id="ex-p1s1-a-item-0">SSH<\/span>[\s\S]*aria-labelledby="ex-p1s1-a-item-0"/);
  const order = renderExercise({ ...base, type: "order", items: [{ key: "a", text: "Scan <ports>" }] });
  assert.match(order, /aria-label="Move &#39;Scan &lt;ports&gt;&#39; up"/);
  assert.match(order, /aria-label="Move &#39;Scan &lt;ports&gt;&#39; down"/);
  assert.match(order, /role="status" data-order-say/);
});

test("the card is not live; only its status line is", () => {
  const slot = exerciseSlot("p1s1-a");
  assert.doesNotMatch(slot, /aria-live/);
  assert.match(slot, /role="group" aria-labelledby="ex-p1s1-a-title"/);
  assert.match(slot, /<div class="exbody" data-ex-body><\/div><p class="sr" role="status" data-ex-say><\/p>/);
});

test("what a screen reader hears after an answer, a hint or a move", () => {
  const a = { ...base, attempts: [] as any[], hints: [] as string[] };
  assert.equal(resultSay(a, a), "");
  assert.equal(resultSay(undefined, a), "");
  assert.equal(resultSay(a, { ...a, attempts: [{ verdict: "correct" }] }), "Correct.");
  assert.equal(resultSay(a, { ...a, attempts: [{ verdict: "incorrect", feedback: "Think of SSH." }] }), "Not yet: Think of SSH.");
  assert.equal(resultSay(a, { ...a, status: "shown", attempts: [{ verdict: "incorrect" }] }), "Not yet. The solution is shown below.");
  const pending = { ...a, attempts: [{ verdict: "pending" }] };
  assert.equal(resultSay(a, pending), "Saved. It is not assessed yet.");
  assert.equal(resultSay(pending, { ...a, attempts: [{ verdict: "partly", feedback: "Half." }] }), "Partly right: Half.");
  assert.equal(resultSay(a, { ...a, hints: ["Look at 22"] }), "Hint 1: Look at 22");
  assert.equal(resultSay(a, { ...a, prediction: "x" }), "Prediction locked in. What actually happens is shown below.");
  assert.equal(resultSay(a, { ...a, disputes: [{ verdict: "learner_right" }] }), "You were right: the exercise was corrected.");
  assert.equal(orderSay("Scan", 2, 5, true), "Scan is now 2 of 5.");
  assert.equal(orderSay("Scan", 1, 5, false), "Scan is already first, 1 of 5.");
  assert.equal(orderSay("Scan", 5, 5, false), "Scan is already last, 5 of 5.");
});

test("the title is read once: inner groups have short names, and the hidden name word is not loose text", () => {
  for (const k of [{ type: "choice", options: ["x"] }, { type: "bug", code: "a" }, { type: "classify", items: ["SSH"], categories: ["a"] }, { type: "order", items: [{ key: "a", text: "A" }] }]) {
    const html = renderExercise({ ...base, ...k });
    assert.equal([...html.matchAll(/aria-labelledby="ex-p1s1-a-title"/g)].length, 0, k.type);
  }
  const text = renderExercise({ ...base, type: "text" });
  assert.match(text, /<span id="ex-p1s1-a-answer" hidden>Your answer,<\/span>/);
  assert.match(text, /aria-labelledby="ex-p1s1-a-answer ex-p1s1-a-title"/);
});

test("after a repaint, focus goes back to the same option, select or arrow", () => {
  const el = (a: Record<string, string>) => ({ getAttribute: (n: string) => a[n] ?? null });
  assert.deepEqual(sameControl(el({ name: "pick", type: "radio", value: "2" })), ['[name="pick"][value="2"]', '[name="pick"]:checked', '[name="pick"]']);
  assert.deepEqual(sameControl(el({ name: "answer" })), ['[name="answer"]']);
  assert.deepEqual(sameControl(el({ "data-item": "3" })), ['[data-item="3"]']);
  assert.deepEqual(sameControl(el({ "data-move": "up" }), 'k"1'), ['li[data-key="k\\"1"] [data-move="up"]']);
  assert.deepEqual(sameControl(el({})), []);
});
