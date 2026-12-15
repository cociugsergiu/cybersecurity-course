// A small regular-expression matcher that runs in time proportional to pattern size times input size, whatever the
// pattern. Expected-output patterns come from lesson files (which can come from someone else) and from AI replies, and a
// backtracking engine can spend minutes on a short pattern such as ^(\w+\s?)*$ and an ordinary answer. Here a pattern is
// compiled once into a Thompson NFA and the input is read once, keeping the set of states reachable so far: no
// backtracking, so the work is bounded by the number of states times the input length, and both are capped.
//
// Only match or no match is needed, so there are no captures, and lazy quantifiers behave like greedy ones.
// Supported: literals and escapes, ., character classes, \d \w \s \D \W \S, ^ $ \b \B, groups ( ) and (?: ), |,
// * + ? {n} {n,} {n,m}, and the flags i, m, s and u. Anything else (backreferences, lookaround, named groups, \p) is
// refused when the pattern is compiled, with a message that says what.
//
// What one character matches (a class, an escape, a literal under the i flag) is asked of the built-in engine, one
// character at a time, with a pattern that matches exactly one character: that cannot backtrack, and it keeps case
// folding, \w under iu and class edge cases exactly as JavaScript has them. The search itself never uses it.

/** A pattern that cannot be used, with a reason a lesson author can act on. */
export class PatternError extends Error {}

/** size: the number of states, which bounds the work of one test at size times input length. */
export type Matcher = { size: number; test(input: string): boolean };

// Bounds that keep a short pattern from becoming a huge machine: x{1000}{1000} would otherwise be a million states.
// One test costs about states x input length steps, so MAX_STATES also bounds time: 500 states on a 6000-character
// answer is a few million steps, around 20 ms. The patterns in the course use under 100.
export const MAX_STATES = 500;
const MAX_REPEAT = 1000, MAX_DEPTH = 50, CACHE = 256;

type Node =
  | { k: "char"; src: string }
  | { k: "assert"; a: "^" | "$" | "b" | "B" }
  | { k: "seq"; items: Node[] }
  | { k: "alt"; options: Node[] }
  | { k: "repeat"; node: Node; min: number; max: number };

const SYNTAX = "^$\\.*+?()[]{}|/";
const QUANT = /^\{(\d+)(,(\d*))?\}/;
const fail = (message: string): never => { throw new PatternError(message); };

/** Read a pattern into a tree. u: the pattern and input are read by code point, as the u flag has it. */
function parse(src: string, u: boolean): Node {
  let i = 0;
  const literal = (ch: string): Node => ({ k: "char", src: SYNTAX.includes(ch) ? "\\" + ch : ch });

  function alt(depth: number): Node {
    const options = [seq(depth)];
    while (src[i] === "|") { i++; options.push(seq(depth)); }
    return options.length === 1 ? options[0] : { k: "alt", options };
  }
  function seq(depth: number): Node {
    const items: Node[] = [];
    while (i < src.length && src[i] !== "|" && src[i] !== ")") items.push(term(depth));
    return { k: "seq", items };
  }
  function term(depth: number): Node {
    const node = atom(depth);
    const q = quantifier();
    if (!q) return node;
    if (node.k === "assert") fail("an anchor or word boundary cannot be repeated");
    return { k: "repeat", node, ...q };
  }
  function quantifier(): { min: number; max: number } | null {
    let min: number, max: number;
    const c = src[i];
    if (c === "*") { min = 0; max = Infinity; i++; }
    else if (c === "+") { min = 1; max = Infinity; i++; }
    else if (c === "?") { min = 0; max = 1; i++; }
    else if (c === "{") {
      const m = QUANT.exec(src.slice(i));
      if (!m) return null; // without the u flag, a { that starts no count is a plain character
      min = Number(m[1]);
      max = m[2] ? (m[3] === "" ? Infinity : Number(m[3])) : min;
      i += m[0].length;
    } else return null;
    if (src[i] === "?") i++; // lazy: the same answer to "does it match anywhere"
    if (min > MAX_REPEAT || (max !== Infinity && max > MAX_REPEAT)) fail(`a count in braces can be at most ${MAX_REPEAT}`);
    if (max < min) fail("a count in braces is out of order");
    return { min, max };
  }
  function atom(depth: number): Node {
    const c = src[i];
    if (c === "(") {
      i++;
      if (src[i] === "?") {
        if (src[i + 1] !== ":") fail("lookahead, lookbehind and named groups are not supported; use ( ) or (?: )");
        i += 2;
      }
      if (depth >= MAX_DEPTH) fail(`groups can be nested at most ${MAX_DEPTH} deep`);
      const inner = alt(depth + 1);
      if (src[i] !== ")") fail("a group is not closed");
      i++;
      return inner;
    }
    if (c === "[") return { k: "char", src: charClass() };
    if (c === ".") { i++; return { k: "char", src: "." }; }
    if (c === "^" || c === "$") { i++; return { k: "assert", a: c }; }
    if (c === "\\") return escape();
    if (c === "*" || c === "+" || c === "?" || (c === "{" && QUANT.test(src.slice(i)))) fail("a repeat has nothing before it to repeat");
    const ch = u ? String.fromCodePoint(src.codePointAt(i)!) : c;
    i += ch.length;
    return literal(ch);
  }
  function escape(): Node {
    const start = i;
    i++;
    const c = src[i];
    if (c === undefined) fail("a pattern cannot end with a backslash");
    if (c === "b" || c === "B") { i++; return { k: "assert", a: c }; }
    if ("dDwWsSnrtfv".includes(c)) { i++; return { k: "char", src: "\\" + c }; }
    if (c === "0") {
      if (/[0-9]/.test(src[i + 1] ?? "")) fail("octal escapes are not supported; use \\x");
      i++;
      return { k: "char", src: "\\0" };
    }
    if (/[1-9]/.test(c)) fail("backreferences are not supported");
    if (c === "x") {
      if (!/^[0-9a-fA-F]{2}$/.test(src.slice(i + 1, i + 3))) fail("\\x needs two hex digits");
      i += 3;
      return { k: "char", src: src.slice(start, i) };
    }
    if (c === "u") {
      const m = (u ? /^u\{[0-9a-fA-F]+\}/.exec(src.slice(i)) : null) ?? /^u[0-9a-fA-F]{4}/.exec(src.slice(i));
      if (!m) fail("\\u needs four hex digits");
      i += m![0].length;
      // With the u flag, an escaped surrogate pair is one character, not two.
      const pair = u && /^u[dD][89abAB]/.test(m![0]) ? /^\\u[dD][c-fC-F][0-9a-fA-F]{2}/.exec(src.slice(i)) : null;
      if (pair) i += pair[0].length;
      return { k: "char", src: src.slice(start, i) };
    }
    if (c === "c") {
      if (!/[A-Za-z]/.test(src[i + 1] ?? "")) fail("\\c needs a letter");
      i += 2;
      return { k: "char", src: src.slice(start, i) };
    }
    if (/[A-Za-z0-9_]/.test(c)) fail(`\\${c} is not supported`);
    const ch = u ? String.fromCodePoint(src.codePointAt(i)!) : c;
    i += ch.length;
    return literal(ch);
  }
  function charClass(): string {
    const start = i;
    i++;
    if (src[i] === "^") i++;
    for (;;) {
      if (i >= src.length) fail("a character class [ ] is not closed");
      const c = src[i];
      if (c === "]") { i++; break; }
      if (c === "\\") {
        const e = src[i + 1];
        if (e === undefined) fail("a character class [ ] is not closed");
        if (/[A-Za-z0-9_]/.test(e) && !"dDwWsSnrtfvb0xuc".includes(e)) fail(`\\${e} is not supported in a character class`);
        if (e === "0" && /[0-9]/.test(src[i + 2] ?? "")) fail("octal escapes are not supported; use \\x");
        i += 2;
        continue;
      }
      i++;
    }
    return src.slice(start, i);
  }

  const tree = alt(0);
  if (i < src.length) fail("a ) has no ( before it");
  return tree;
}

/** A test for one character, asked of the built-in engine once per distinct character and remembered. */
function predicate(src: string, flags: string): (ch: string) => boolean {
  let re: RegExp;
  try { re = new RegExp("^(?:" + src + ")$", flags); } catch { return fail(`${src} is not a valid character or class`); }
  const ascii = new Int8Array(128).fill(-1), other = new Map<string, boolean>();
  return (ch) => {
    if (ch.length === 1) {
      const c = ch.charCodeAt(0);
      if (c < 128) {
        if (ascii[c] < 0) ascii[c] = re.test(ch) ? 1 : 0;
        return ascii[c] === 1;
      }
    }
    let hit = other.get(ch);
    if (hit === undefined) {
      if (other.size >= 4096) other.clear();
      other.set(ch, (hit = re.test(ch)));
    }
    return hit;
  };
}

const CHAR = 0, SPLIT = 1, ASSERT = 2, MATCH = 3;
const lineEnd = (c: number) => c === 0x0a || c === 0x0d || c === 0x2028 || c === 0x2029;

function build(source: string, flags: string): Matcher {
  const u = flags.includes("u"), multiline = flags.includes("m");
  const charFlags = flags.replace("m", ""); // one character never meets a line end inside it
  const tree = parse(source, u);

  const kind: number[] = [], out1: number[] = [], out2: number[] = [], test: ((ch: string) => boolean)[] = [], anchor: string[] = [];
  const preds = new Map<string, (ch: string) => boolean>(); // copies made by {n,m} share one test and its memory
  const state = (k: number, a: number, b = -1) => {
    if (kind.length >= MAX_STATES) fail("the pattern is too large; use fewer or smaller counts in braces");
    kind.push(k); out1.push(a); out2.push(b); test.push(null as any); anchor.push("");
    return kind.length - 1;
  };
  // Builds node so that it continues at next, and returns its first state.
  const emit = (node: Node, next: number): number => {
    switch (node.k) {
      case "char": {
        const s = state(CHAR, next);
        let p = preds.get(node.src);
        if (!p) preds.set(node.src, (p = predicate(node.src, charFlags)));
        test[s] = p;
        return s;
      }
      case "assert": { const s = state(ASSERT, next); anchor[s] = node.a; return s; }
      case "seq": { let s = next; for (let j = node.items.length - 1; j >= 0; j--) s = emit(node.items[j], s); return s; }
      case "alt": {
        const starts = node.options.map((o) => emit(o, next));
        let s = starts.at(-1)!;
        for (let j = starts.length - 2; j >= 0; j--) s = state(SPLIT, starts[j], s);
        return s;
      }
      case "repeat": {
        let s = next;
        if (node.max === Infinity) {
          const loop = state(SPLIT, -1, next);
          out1[loop] = emit(node.node, loop);
          s = loop;
        } else {
          for (let j = node.min; j < node.max; j++) { const opt = state(SPLIT, -1, next); out1[opt] = emit(node.node, s); s = opt; }
        }
        for (let j = 0; j < node.min; j++) s = emit(node.node, s);
        return s;
      }
    }
  };
  const start = emit(tree, state(MATCH, -1));
  const word = predicate("\\w", flags.includes("i") && u ? "iu" : "");
  // Each character state gets the number of its test, so one character is tested once per test, not once per state.
  const n = kind.length, tests = [...preds.values()], testOf = new Int32Array(n).fill(-1);
  for (let s = 0; s < n; s++) if (kind[s] === CHAR) testOf[s] = tests.indexOf(test[s]);

  return {
    size: n,
    test(input: string): boolean {
      const len = input.length;
      const mark = new Int32Array(n), stack = new Int32Array(n);
      let cur = new Int32Array(n), next = new Int32Array(n);
      const seen = new Int32Array(tests.length), passed = new Uint8Array(tests.length);
      let gen = 0, curLen = 0, nextLen = 0;
      const isWord = (at: number) => at >= 0 && at < len && word(input[at]);
      const holds = (a: string, p: number) =>
        a === "^" ? p === 0 || (multiline && lineEnd(input.charCodeAt(p - 1)))
        : a === "$" ? p === len || (multiline && lineEnd(input.charCodeAt(p)))
        : (isWord(p - 1) !== isWord(p)) === (a === "b");
      // Adds s and every state reachable from it without reading a character to next. True when that reaches the end.
      const add = (s: number, p: number): boolean => {
        if (mark[s] === gen) return false;
        mark[s] = gen;
        const k0 = kind[s];
        if (k0 === CHAR) { next[nextLen++] = s; return false; } // the usual case, without the stack
        let top = 0;
        stack[top++] = s;
        while (top) {
          const x = stack[--top];
          const k = kind[x];
          if (k === MATCH) return true;
          if (k === CHAR) { next[nextLen++] = x; continue; }
          if (k === ASSERT && !holds(anchor[x], p)) continue;
          const a = out1[x], b = k === SPLIT ? out2[x] : a;
          if (mark[a] !== gen) { mark[a] = gen; stack[top++] = a; }
          if (mark[b] !== gen) { mark[b] = gen; stack[top++] = b; }
        }
        return false;
      };
      gen++;
      if (add(start, 0)) return true;
      for (let p = 0; p < len;) {
        [cur, next] = [next, cur];
        curLen = nextLen;
        nextLen = 0;
        const ch = u ? String.fromCodePoint(input.codePointAt(p)!) : input[p];
        p += ch.length;
        gen++;
        if (add(start, p)) return true; // a match may start at any position, as RegExp.prototype.test searches
        for (let j = 0; j < curLen; j++) {
          const x = cur[j], t = testOf[x];
          if (seen[t] !== gen) { seen[t] = gen; passed[t] = test[x](ch) ? 1 : 0; }
          if (passed[t] && add(out1[x], p)) return true;
        }
      }
      return false;
    },
  };
}

const compiled = new Map<string, Matcher>();

/** Compile a pattern for linear-time matching, or throw a PatternError saying why it cannot be used. */
export function compilePattern(source: string, flags = ""): Matcher {
  const key = flags + "/" + source;
  const hit = compiled.get(key);
  if (hit) return hit;
  if (typeof source !== "string" || typeof flags !== "string") fail("a pattern must be text");
  if (!/^[imsu]*$/.test(flags) || new Set(flags).size !== flags.length) fail("the flags can only be i, m, s and u, each once");
  // Never accept what JavaScript itself would refuse; this only parses, it runs nothing.
  try { new RegExp(source, flags); } catch { fail("it is not a valid regular expression"); }
  const m = build(source, flags);
  if (compiled.size >= CACHE) compiled.clear();
  compiled.set(key, m);
  return m;
}
