// How the code hangs together: no file imports itself round a loop, and the page's data modules stay plain data.
// A loop of imports works until the day one module reads another's export before it has run; then a screen breaks for
// no reason anyone can see. Every loop is listed, so the message says where to cut.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { REPO } from "./helpers.ts";

/** Every .ts file under the folders, and what each imports at load time (type-only imports and import() left out). */
function graph(dirs: string[]): Map<string, string[]> {
  const files: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith(".ts")) files.push(p); } };
  for (const d of dirs) walk(path.join(REPO, d));
  const known = new Set(files), out = new Map<string, string[]>();
  for (const f of files) {
    const deps = new Set<string>();
    for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
      if (!m[1].startsWith(".")) continue;
      const t = path.resolve(path.dirname(f), m[1]).replace(/\.js$/, ".ts"); // the page imports .js; the file is .ts
      if (known.has(t)) deps.add(t);
    }
    out.set(f, [...deps]);
  }
  return out;
}

/** One loop for each import that is part of one: the import, then the shortest way back. */
function cycles(g: Map<string, string[]>): string[] {
  const found: string[] = [];
  for (const [a, deps] of g) for (const b of deps) { const l = loop(g, a, b); if (l) found.push(l); }
  return found;
}

/** The shortest path b → … → a, written as a → b → … → a; null when b never leads back to a. */
function loop(g: Map<string, string[]>, a: string, b: string): string | null {
  const back = new Map<string, string | null>([[b, null]]), queue = [b];
  while (queue.length) {
    const x = queue.shift()!;
    if (x === a) break;
    for (const y of g.get(x) ?? []) if (!back.has(y)) { back.set(y, x); queue.push(y); }
  }
  if (!back.has(a)) return null;
  const p: string[] = [];
  for (let x: string | null | undefined = a; x; x = back.get(x)) p.unshift(x);
  return [a, ...p].map((f) => path.relative(REPO, f)).join(" -> ");
}

test("the page's modules import no loop", () => {
  const found = cycles(graph(["ui"]));
  assert.deepEqual(found, [], `import loops in ui/:\n${found.join("\n")}`);
});

test("the server's and core's modules import no loop", () => {
  const found = cycles(graph(["core", "server"]));
  assert.deepEqual(found, [], `import loops in core/ and server/:\n${found.join("\n")}`);
});

test("the check finds a loop when there is one", () => {
  const f = (n: string) => path.join(REPO, n);
  const g = new Map([[f("a.ts"), [f("b.ts")]], [f("b.ts"), [f("c.ts")]], [f("c.ts"), [f("a.ts")]], [f("d.ts"), [f("a.ts")]]]);
  const found = cycles(g);
  assert.equal(found.length, 3); // each import of the loop, not d's
  assert.ok(found.includes("a.ts -> b.ts -> c.ts -> a.ts"), found.join("\n"));
});

test("the page's state and its server calls are plain data: they touch no page and import no screen", () => {
  for (const name of ["ui/app/state.ts", "ui/app/api.ts"]) {
    const src = readFileSync(path.join(REPO, name), "utf8"), code = src.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
    assert.doesNotMatch(code, /\bdocument\b|\bwindow\b|HTMLElement|querySelector/, `${name} touches the page`);
    assert.doesNotMatch(code, /from "\.\.\/(components|views|effects)\//, `${name} imports a part of the page`);
  }
  // What the page does on a new load (chat, notices, menu links) is wired up once, at the start.
  const main = readFileSync(path.join(REPO, "ui/main.ts"), "utf8");
  for (const part of ["onLoad(", "showChat()", "budgetNotice(", "staleNotice(", "data-feature"]) assert.ok(main.includes(part), part);
});
