// The rules that keep Hex from looking like a loop (ui/components/hex-life.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { FIDGETS, FREE, holdFace, pace, pickFree, untilFidget, WAVING, type Pose } from "../ui/components/hex-life.ts";

test("he never goes back to either of the last two things he did, and works more than he sulks", () => {
  const seen: Pose[] = ["hello"];
  for (let i = 0; i < 3000; i++) {
    const { pose } = FREE[pickFree(seen.slice(-2))];
    assert.ok(!seen.slice(-2).includes(pose));
    if (seen.at(-1) === "hello") assert.ok(pose !== "grumpy" && pose !== "sleep");
    seen.push(pose);
  }
  const count = (p: Pose) => seen.filter((s) => s === p).length;
  for (const { pose } of FREE) assert.ok(count(pose) > 0, pose);
  assert.ok(count("read") > count("grumpy"));
  assert.ok(count("hack") > count("sleep"));
});

test("the edges of chance still give a pose", () => {
  assert.equal(FREE[pickFree([], () => 0)].pose, "hello");
  assert.ok(FREE[pickFree(["grumpy"], () => 0.999999)]);
});

test("waving is short: two waves, and the pose itself ends soon after", () => {
  const hello = FREE.find((f) => f.pose === "hello")!;
  assert.ok(WAVING > 4.8 * 1.52 && WAVING < 4.8 * 2); // in the quiet half of the second loop of hx-wave (hex.css)
  assert.ok(hello.most <= 10);
});

test("blinks stay blinks, other faces vary, and every fidget ends where it began", () => {
  assert.equal(holdFace(1), 1);
  assert.notEqual(holdFace(16, () => 0), holdFace(16, () => 1));
  for (const r of [0, 0.5, 1]) { assert.ok(untilFidget(() => r) >= 50); assert.ok(pace(() => r) > 0.8 && pace(() => r) < 1.2); }
  for (const { frames } of FIDGETS) { assert.equal(frames[0].transform, "none"); assert.equal(frames.at(-1)!.transform, "none"); }
});
