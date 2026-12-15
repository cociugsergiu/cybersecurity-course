// Moving between pages: the window title, what counts as unsaved input, drafts kept in the browser, the skip link.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { differs, trimDrafts, undoMove, windowTitle } from "../ui/app/screen.ts";

const ui = (file: string) => readFile(new URL("../ui/" + file, import.meta.url), "utf8");

test("the window title names the page, the part of the app it is in, and the app", () => {
  assert.equal(windowTitle("Progress"), "Progress · Course Studio");
  assert.equal(windowTitle("What a packet is", "Lessons"), "What a packet is · Lessons · Course Studio");
  assert.equal(windowTitle("Lessons", "Lessons"), "Lessons · Course Studio"); // never the same word twice
  assert.equal(windowTitle("  Knowledge\n  gaps ", ""), "Knowledge gaps · Course Studio");
  assert.equal(windowTitle("", ""), "Course Studio");
});

test("a field is unsaved only when it differs from what the page drew", () => {
  assert.equal(differs({ kind: "text", value: "", def: "" }), false);
  assert.equal(differs({ kind: "text", value: "my notes", def: "" }), true);
  assert.equal(differs({ kind: "check", value: true, def: true }), false);
  assert.equal(differs({ kind: "check", value: false, def: true }), true);
  assert.equal(differs({ kind: "select", value: 0, def: -1 }), false); // nothing marked: the first option is the default
  assert.equal(differs({ kind: "select", value: 2, def: 2 }), false);
  assert.equal(differs({ kind: "select", value: 1, def: -1 }), true);
});

test("only the newest drafts are kept", () => {
  const all: Record<string, { at: number }> = {};
  for (let i = 0; i < 40; i++) all["review:g" + i] = { at: i };
  (all as any).broken = { fields: {} };
  const kept = trimDrafts(all, 30);
  assert.equal(Object.keys(kept).length, 30);
  assert.ok(kept["review:g39"] && !kept["review:g9"] && !("broken" in kept));
});

test("the page has a skip link first, titles that can take focus, and the forms kept as drafts", async () => {
  const html = await ui("index.html");
  assert.match(html, /<body>\s*<a class="skip" href="#view">Skip to content<\/a>/);
  assert.match(html, /<main id="view" tabindex="-1" aria-busy="true">/);
  assert.match(await ui("components/page-head.ts"), /<h1 tabindex="-1"/);
  assert.match(await ui("views/create.ts"), /data-form="course" data-keep="create"/);
  assert.match(await ui("components/review.ts"), /data-keep="review:/);
  const nav = await ui("components/nav.ts"), follow = nav.slice(nav.indexOf("// Following a link"), nav.indexOf("sync();\n});", nav.indexOf("// Following a link")));
  assert.ok(follow && !follow.includes("blur()")); // following a link keeps focus until the page title takes it
  for (const file of ["app/router.ts", "app/view.ts", "views/create.ts", "components/review.ts", "components/page-head.ts", "index.html"]) {
    const text = await ui(file);
    assert.doesNotMatch(text, /\sstyle="/, file); // the page allows no inline styles
    assert.doesNotMatch(text, /\son[a-z]+="/, file); // nor inline handlers
  }
});

test("staying on a page after a cancelled move steps through history instead of rewriting it", () => {
  assert.equal(undoMove(null, 3), "back"); // a link made a new entry
  assert.equal(undoMove(2, 3), 1); // Back was pressed: forward again
  assert.equal(undoMove(5, 3), -2); // Forward twice: back twice
  assert.equal(undoMove(3, 3), "replace"); // the address changed in place
});

test("focus rules: no blur in the menu, each style rule once, the title ring solid", async () => {
  const nav = await ui("components/nav.ts");
  assert.doesNotMatch(nav, /\.blur\(\)/);
  const css = await ui("styles/base.css");
  assert.equal(css.split(".skip{").length - 1, 1);
  assert.equal(css.split('h1[tabindex="-1"]:focus-visible').length - 1, 1);
  assert.doesNotMatch(css, /h1\[tabindex="-1"\]:focus-visible\{[^}]*color-mix/);
  assert.doesNotMatch(await ui("app/events.ts"), /view\.focus\(\)/);
});
