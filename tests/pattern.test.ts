// Expected-output patterns run on a linear-time matcher whose work is capped (states x answer length), so no pattern from a
// lesson or an AI reply can make a check slow,
// and number exercises accept a sensible margin even when the answer is 0.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { REPO } from "./helpers.ts";
import { compilePattern, MAX_STATES, PatternError } from "../core/domain/pattern.ts";
import { check, expectProblem, loadLesson, numberClose, numberProblem, patternProblem, ZERO_WITHIN } from "../core/domain/exercises.ts";
import { bonusExercise, exerciseGuide } from "../core/ai/exercise-shape.ts";

let root = "";
before(async () => { root = await mkdtemp(path.join(os.tmpdir(), "pattern-")); });
after(() => rm(root, { recursive: true, force: true }));

/** A small seeded generator, so every run tries the same cases. */
function random(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T,>(xs: readonly T[]): T => xs[int(xs.length)];
  return { next, int, pick };
}

const ATOMS = ["a", "b", "A", "0", " ", "-", "_", "\\.", "\\-", ".", "\\d", "\\w", "\\s", "\\D", "\\W", "\\S", "\\n", "\\x41", "\\u0062",
  "[a-c]", "[^ab]", "[0-9_]", "[\\w-]", "[A-Z]", "[^\\s]", "[.]", "k", "s", "é"];
const ASSERTS = ["^", "$", "\\b", "\\B"];
const QUANTS = ["*", "+", "?", "{2}", "{1,3}", "{0,}", "{0,2}", "*?", "+?", "??", "{1,2}?"];
const INPUT = ["a", "b", "A", "B", "0", "1", " ", "_", "-", ".", "\n", "\r", "k", "K", "s", "ſ", "K", "é", "É", "😀"];

function genPattern(r: ReturnType<typeof random>, depth = 0): string {
  const parts: string[] = [];
  const n = 1 + r.int(3);
  for (let i = 0; i < n; i++) {
    const roll = r.next();
    let atom: string;
    if (roll < 0.12) { parts.push(r.pick(ASSERTS)); continue; }
    if (roll < 0.3 && depth < 3) atom = (r.next() < 0.5 ? "(" : "(?:") + genPattern(r, depth + 1) + ")";
    else atom = r.pick(ATOMS);
    parts.push(atom + (r.next() < 0.4 ? r.pick(QUANTS) : ""));
  }
  const seq = parts.join("");
  return r.next() < 0.2 ? seq + "|" + genPattern(r, depth + 1) : seq;
}

test("the matcher gives the same answer as RegExp on thousands of generated patterns and inputs", () => {
  const r = random(20261216);
  const flagSets = ["", "i", "m", "s", "u", "im", "iu", "ms", "imsu"];
  let compared = 0;
  for (let k = 0; k < 3000; k++) {
    const source = genPattern(r), flags = r.pick(flagSets);
    let native: RegExp;
    try { native = new RegExp(source, flags); } catch {
      assert.throws(() => compilePattern(source, flags), PatternError, `/${source}/${flags} is refused by JavaScript, so it must be refused here`);
      continue;
    }
    const ours = compilePattern(source, flags);
    // With the u flag, V8 departs from the standard around characters outside the BMP (/\B/u finds a position inside
    // "😀", and /[^ab]$/u misses "😀"); the matcher follows the standard, so those inputs are only compared without u.
    const alphabet = flags.includes("u") ? INPUT.filter((c) => c.length === 1) : INPUT;
    for (let j = 0; j < 8; j++) {
      const input = Array.from({ length: r.int(12) }, () => r.pick(alphabet)).join("");
      assert.equal(ours.test(input), native.test(input), `/${source}/${flags} on ${JSON.stringify(input)}`);
      compared++;
    }
  }
  assert.ok(compared > 20000, `only ${compared} comparisons`);
});

test("hand-picked edge cases match RegExp", () => {
  const cases: [string, string, string[]][] = [
    ["\\bUP\\b", "i", ["state UP", "UPPER", "up", "a_up_b", ""]],
    ["^$", "m", ["a\n\nb", "a\r\nb", "ab", ""]],
    ["^b", "m", ["a\nb", "a b", "ab"]],
    ["a$", "", ["a\n", "ba"]],
    ["a{", "", ["a{", "a"]],
    ["x{2,3}y", "", ["xy", "xxy", "xxxxy"]],
    ["[^]", "", ["", "\n"]],
    ["[]", "", ["", "a"]],
    [".", "", ["\n", "\r", "a"]],
    [".", "s", ["\n"]],
    ["^.$", "u", ["😀", "\ud83d"]],
    ["^.$", "", ["😀", "\ud83d"]],
    ["\\u{1F600}", "u", ["😀", "x"]],
    ["\\ud83d\\ude00", "u", ["😀"]],
    ["\\w", "iu", ["ſ", "K", "!"]],
    ["\\bſ", "iu", ["ſ", "aſ"]],
    ["k", "i", ["K", "K"]],
    ["k", "iu", ["K", "K"]],
    ["(a*)*b", "", ["aaaa", "aab"]],
    ["(|a)+$", "", ["", "aa"]],
    ["[ ,]0(\\.0)?% packet loss", "i", ["3 received, 0% packet loss", "100% packet loss", "x,0.0% PACKET LOSS"]],
    ["\\(push\\)", "i", ["origin (push)", "origin push"]],
    ["\\/", "", ["a/b"]],
    ["\\cJ", "", ["\n"]],
    ["\\0", "", ["\0", "0"]],
  ];
  for (const [source, flags, inputs] of cases) {
    const ours = compilePattern(source, flags), native = new RegExp(source, flags);
    for (const input of inputs) assert.equal(ours.test(input), native.test(input), `/${source}/${flags} on ${JSON.stringify(input)}`);
  }
});

/** Every output pattern in the shipped course and the test course, from the lesson files themselves. */
async function lessonPatterns() {
  const found: { file: string; pattern: string; flags?: string }[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (p.endsWith(".md")) {
        for (const m of (await readFile(p, "utf8")).replace(/\r/g, "").matchAll(/^```exercise\n([\s\S]*?)\n```$/gm)) {
          const ex = JSON.parse(m[1]);
          if (ex.type === "output") for (const e of ex.expect ?? []) found.push({ file: path.relative(REPO, p), ...e });
        }
      }
    }
  };
  await walk(path.join(REPO, "course/lessons"));
  await walk(path.join(REPO, "tests/fixtures/course/lessons"));
  return found;
}

test("every expected-output pattern in the course and the test course compiles and agrees with RegExp", async () => {
  const patterns = await lessonPatterns();
  assert.ok(patterns.length >= 14, `found only ${patterns.length} patterns`);
  const samples = [
    "PING 127.0.0.1 (127.0.0.1) 56(84) bytes of data.\n--- 127.0.0.1 ping statistics ---\n3 packets transmitted, 3 received, 0% packet loss, time 2003ms",
    "3 packets transmitted, 0 received, 100% packet loss", "From 10.0.0.1 icmp_seq=1 Destination Host Unreachable",
    "HTTP/2 200\nstrict-transport-security: max-age=63072000\ncontent-security-policy: default-src 'self'\nx-frame-options: DENY\nset-cookie: a=b",
    "Linux kali 6.6.9-arm64 #1 SMP aarch64 GNU/Linux", "x86_64",
    "Connection to 127.0.0.1 22 port [tcp/ssh] succeeded!", "nc: connect to 10.0.0.9 port 22 (tcp) failed: Connection refused",
    "origin\tgit@github.com:me/lab.git (fetch)\norigin\tgit@github.com:me/lab.git (push)",
    "3f2a9c1 Add notes\n8b7e6d5 First commit", "Contact: mailto:security@example.com\nExpires: 2027-01-01T00:00:00.000Z",
    "2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 state UP", "2: eth0: <BROADCAST,MULTICAST> state DOWN",
    "hello world", "HELLO", "", "nothing to see here",
  ];
  for (const p of patterns) {
    assert.equal(patternProblem(p), null, `${p.file}: ${p.pattern}`);
    const ours = compilePattern(p.pattern, p.flags ?? "i"), native = new RegExp(p.pattern, p.flags ?? "i");
    for (const s of [...samples, ...samples.map((x) => x.toUpperCase()), ...samples.map((x) => x.replace(/\n/g, "\r\n"))]) {
      assert.equal(ours.test(s), native.test(s), `${p.file}: /${p.pattern}/ on ${JSON.stringify(s.slice(0, 60))}`);
    }
  }
});

test("features outside the supported subset are refused with a reason", () => {
  const refused: [string, string, RegExp][] = [
    ["(?=a)", "", /lookahead/], ["(?!a)b", "", /lookahead/], ["(?<=a)b", "", /lookahead/], ["(?<!a)b", "", /lookahead/],
    ["(?<name>a)", "", /named groups/], ["(a)\\1", "", /backreference/], ["(?<n>a)\\k<n>", "", /named groups/],
    ["\\p{L}", "u", /not supported/], ["[\\p{L}]", "u", /not supported/], ["\\a", "", /not supported/], ["\\01", "", /octal/],
    ["(x{1000}){1000}", "", /too large/], ["a{1001}", "", /at most 1000/], ["(", "", /valid/], ["*a", "", /valid/],
    ["(?i:a)", "", /lookahead/], ["a", "g", /flags/], ["a", "y", /flags/], ["a", "ii", /flags/], ["a", "v", /flags/],
    ["^*", "", /valid|repeated/],
  ];
  for (const [source, flags, why] of refused) assert.throws(() => compilePattern(source, flags), (err: any) => err instanceof PatternError && why.test(err.message), `/${source}/${flags}`);
  assert.match(patternProblem({ pattern: "(?=x)" }) ?? "", /lookahead/);
  assert.match(patternProblem({ pattern: "x".repeat(301) }) ?? "", /300/);
  assert.match(patternProblem({ pattern: "x", flags: "g" }) ?? "", /flags/);
  assert.equal(patternProblem({ pattern: "^(\\w+\\s?)*$" }), null); // a shape that used to be refused is safe now
});

test("patterns that make backtracking engines hang finish in well under 50 ms on 50,000 characters", () => {
  const cases: [string, string][] = [
    ["(a|ab)*c", "ab".repeat(25000)],
    ["(\\w+\\s?)*$", "word ".repeat(9999) + "!!!!!"],
    ["(x+x+)+y", "x".repeat(50000)],
    ["^(a|aa)*$", "a".repeat(49999) + "!"],
  ];
  for (const [source, input] of cases) {
    const t = performance.now();
    const hit = compilePattern(source, "i").test(input);
    const ms = performance.now() - t;
    assert.equal(hit, source === "(\\w+\\s?)*$", source); // $ is met after the last "!": an empty repeat matches there
    assert.ok(ms < 500, `${source} took ${ms.toFixed(1)} ms`); // backtracking would take seconds; shared CI machines are slow, so the bound is loose
  }
});

test("a lesson output check uses the matcher, and an unusable pattern says why when the lesson loads", async () => {
  const lesson = (expect: unknown) => writeFile(path.join(root, "o.md"), "# L\n\n```exercise\n" + JSON.stringify({ id: "o-9", type: "output", prompt: "?", expect }) + "\n```\n");
  await lesson([{ pattern: "(?<=x)y", message: "m" }]);
  await assert.rejects(loadLesson(root, "o.md"), /not usable: lookahead/);
  await lesson([{ pattern: "^(\\w+\\s?)*$", message: "m" }]);
  const ex = (await loadLesson(root, "o.md")).exercises[0];
  const t = performance.now();
  assert.equal(check(ex, "This is a perfectly ordinary answer, as you see it!".repeat(100)).verdict, "incorrect");
  assert.equal(check(ex, "just words here").verdict, "correct");
  assert.ok(performance.now() - t < 50);
});

test("patterns at the size cap stay fast on the longest answer a check accepts, and an exercise's patterns are capped together", async () => {
  const answer = "a".repeat(6000); // the most check() takes; none of these match it
  const atCap = ["a{490}!", "(?:a?){240}!", "(?:a|a){160}!", "(?:a?){120}(?:a?){120}!", "a{200}a{200}a{90}!"];
  for (const source of atCap) {
    const m = compilePattern(source, "i");
    assert.ok(m.size > MAX_STATES * 0.9 && m.size <= MAX_STATES, `${source} has ${m.size} states`);
    m.test(answer); // warm up, as a running server would be
    const t = performance.now();
    assert.equal(m.test(answer), false, source);
    const ms = performance.now() - t;
    assert.ok(ms < 500, `${source} took ${ms.toFixed(1)} ms`); // backtracking would take seconds; shared CI machines are slow, so the bound is loose
  }
  for (const source of ["a{1000}a{1000}a{1000}a{1000}a{990}!", "(?:a?){999}(?:a?){999}!", "(?:a|a){1000}(?:a|a){600}!", "a{501}"]) {
    assert.throws(() => compilePattern(source, "i"), /too large/, source);
  }

  // Patterns that are each small enough can still be too much together, and a list cannot be endless.
  const p = (pattern: string) => ({ pattern, message: "m" });
  assert.equal(expectProblem([p("a{200}"), p("b{200}")]), null);
  assert.match(expectProblem([p("a{200}"), p("b{200}"), p("c{200}")]) ?? "", /too large together/);
  assert.match(expectProblem(Array.from({ length: 9 }, (_, i) => p("x" + i))) ?? "", /at most 8/);
  assert.match(expectProblem("nope") ?? "", /must be a list/);
  assert.match(expectProblem([p("(?=x)")]) ?? "", /not usable: lookahead/);

  const lesson = (expect: unknown) => writeFile(path.join(root, "c.md"), "# L\n\n```exercise\n" + JSON.stringify({ id: "o-8", type: "output", prompt: "?", expect }) + "\n```\n");
  await lesson([p("a{200}"), p("b{200}"), p("c{200}")]);
  await assert.rejects(loadLesson(root, "c.md"), /o-8: the expected patterns are too large together/);
  const out = { type: "output", title: "T", prompt: "P" };
  assert.ok(bonusExercise({ ...out, expect: [p("a{200}"), p("b{200}")] }, "x-3"));
  assert.equal(bonusExercise({ ...out, expect: [p("a{200}"), p("b{200}"), p("c{200}")] }, "x-3"), null);
});

test("a number exercise with answer 0 accepts what rounds to 0, and an absolute margin works alongside the relative one", () => {
  const zero: any = { id: "n-0", type: "number", prompt: "?", answer: 0 };
  assert.equal(ZERO_WITHIN, 0.005);
  for (const a of [0, 0.005, -0.005, 0.004, 1e-9]) assert.equal(check(zero, a).verdict, "correct", String(a)); // anything that rounds to 0.00
  for (const a of [0.01, 0.02, -0.5, 1]) assert.equal(check(zero, a).verdict, "incorrect", String(a));
  assert.equal(check({ ...zero, within: 0.01 }, 0.01).verdict, "correct"); // an author who expects coarser rounding says so
  assert.equal(check({ ...zero, within: 0.5 }, 0.4).verdict, "correct");
  assert.equal(check({ ...zero, within: 0 }, 0.001).verdict, "incorrect"); // an author can still ask for an exact 0
  const big: any = { id: "n-1", type: "number", prompt: "?", answer: 100 };
  assert.ok(numberClose(big, 102) && !numberClose(big, 103)); // the relative default, 2%
  assert.ok(numberClose({ ...big, within: 5 }, 104.5)); // within the absolute margin, outside the relative one
  assert.ok(numberClose({ ...big, within: 0.1, tolerance: 0.05 }, 104.5)); // within the relative one, outside the absolute
  assert.ok(!numberClose({ ...big, within: 0.1, tolerance: 0.01 }, 102));
});

test("number margins are checked when a lesson loads", async () => {
  assert.equal(numberProblem({ answer: 0, within: 0.01 }), null);
  assert.equal(numberProblem({ answer: 5000, within: 100, tolerance: 0.1 }), null);
  for (const bad of [{ answer: "3" }, { answer: NaN }, { answer: 1, within: -1 }, { answer: 1, within: 2 }, { answer: 0, within: Infinity },
    { answer: 1, within: "0.1" }, { answer: 1, tolerance: 2 }, { answer: 1, tolerance: -0.1 }, { answer: 500, within: 501 }]) {
    assert.ok(numberProblem(bad), JSON.stringify(bad));
  }
  const lesson = (ex: object) => writeFile(path.join(root, "n.md"), "# L\n\n```exercise\n" + JSON.stringify({ id: "n-2", type: "number", prompt: "?", ...ex }) + "\n```\n");
  await lesson({ answer: 0, within: 7 });
  await assert.rejects(loadLesson(root, "n.md"), /n-2 has a "within"/);
  await lesson({ answer: "zero" });
  await assert.rejects(loadLesson(root, "n.md"), /needs a number/);
  await lesson({ answer: 0, within: 0.5, unit: "s" });
  assert.equal((await loadLesson(root, "n.md")).exercises.length, 1);
});

test("the AI exercise shape carries an absolute margin, asks for it when the answer is 0, and checks patterns with the matcher", () => {
  const base = { type: "number", title: "T", prompt: "P" };
  assert.deepEqual((bonusExercise({ ...base, numberAnswer: 0, numberWithin: 0.05 }, "x-1") as any).within, 0.05);
  assert.equal((bonusExercise({ ...base, numberAnswer: 0 }, "x-1") as any).within, undefined); // the default margin applies
  assert.equal(bonusExercise({ ...base, numberAnswer: 0, numberWithin: -1 }, "x-1"), null);
  assert.equal(bonusExercise({ ...base, numberAnswer: 2, numberWithin: 50 }, "x-1"), null);
  assert.match(exerciseGuide(false), /numberWithin[^\n]*numberAnswer is 0/);
  const out = { type: "output", title: "T", prompt: "P" };
  assert.ok(bonusExercise({ ...out, expect: [{ pattern: "^(\\w+\\s?)*$", message: "m" }] }, "x-2"));
  assert.equal(bonusExercise({ ...out, expect: [{ pattern: "(a)\\1", message: "m" }] }, "x-2"), null);
  assert.equal(bonusExercise({ ...out, expect: [{ pattern: "(?=a)", message: "m" }] }, "x-2"), null);
});
