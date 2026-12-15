// Static checks on the page's motion and markup: the motion switch is the one place that reads the system preference,
// every animation stops under it, and no markup carries inline styles or handlers (the CSP would block them).
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

const ui = path.join(import.meta.dirname, "..", "ui");
async function files(dir: string, ext: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await files(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

test("only components/motion.ts reads the system's reduced-motion preference in script", async () => {
  for (const file of await files(ui, ".ts")) {
    if (file.endsWith(path.join("components", "motion.ts"))) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), /matchMedia\([^)]*prefers-reduced-motion/, path.relative(ui, file));
  }
});

test("reduced motion stops every animation and transition, and the Settings card offers it", async () => {
  const tokens = await readFile(path.join(ui, "styles", "tokens.css"), "utf8");
  assert.match(tokens, /:root\[data-motion=reduced\] \*[^{]*\{animation:none!important;transition-duration:0s!important/);
  const motion = await readFile(path.join(ui, "components", "motion.ts"), "utf8");
  assert.match(motion, /export const scrollBehavior/);
  assert.match(motion, /dataset\.motion = "reduced"/);
  assert.match(await readFile(path.join(ui, "views", "settings.ts"), "utf8"), /motionCard\(\)/);
});

test("finds can be taken without the pointer, and tooltips stay hoverable", async () => {
  const rank = await readFile(path.join(ui, "components", "rank.ts"), "utf8");
  assert.match(rank, /<button type="button"[^>]*data-take-find/);
  assert.doesNotMatch(rank, /motionOK\(\) \|\| flags/); // the counter shows with motion reduced too
  assert.match(rank, /e\.key !== "Escape"/);
  const tip = await readFile(path.join(ui, "styles", "components", "tooltip.css"), "utf8");
  assert.doesNotMatch(tip.match(/\.ctip\{[^}]*\}/)![0], /pointer-events:none/);
});

test("no markup in the page's scripts carries an inline style or event handler", async () => {
  for (const file of await files(ui, ".ts")) {
    const text = await readFile(file, "utf8");
    assert.doesNotMatch(text, /\sstyle="/, path.relative(ui, file));
    assert.doesNotMatch(text, /<[a-z][^>]*\son[a-z]+=["'$]/, path.relative(ui, file));
  }
});

test("a find is announced, Escape on a tooltip does only that, and the Motion card follows the system", async () => {
  const bg = await readFile(path.join(ui, "effects", "page-background.ts"), "utf8");
  assert.match(bg, /setAttribute\("role", "status"\)/);
  assert.match(bg, /returnFind\(\); say\(/); // a failed save is said, not silent
  const rank = await readFile(path.join(ui, "components", "rank.ts"), "utf8");
  assert.match(rank, /visibility === "visible"/); // a lingering tooltip counts as open
  assert.match(rank, /if \(dismissed\) e\.stopPropagation\(\);\n\}, true\)/);
  const motion = await readFile(path.join(ui, "components", "motion.ts"), "utf8");
  assert.match(motion, /aria-labelledby="motion-head" aria-describedby="motion-note"/);
  assert.doesNotMatch(motion, /<legend/); // the group is named once, by its heading
  assert.match(motion, /onMotionChange\(\(\) => \{\n  document\.querySelectorAll<HTMLElement>\("\[data-motion-card\]"\)/);
});

test("the Reduced choice applies before first paint, scrolls follow it, and moving text is read once", async () => {
  assert.match(await readFile(path.join(ui, "boot.ts"), "utf8"), /if \(read\("motion"\) === "reduced"\) root\.dataset\.motion = "reduced";/);
  for (const file of await files(ui, ".ts")) {
    if (file.endsWith(path.join("components", "motion.ts"))) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), /behavior: "smooth"/, path.relative(ui, file)); // scrollBehavior() decides
  }
  const motion = await readFile(path.join(ui, "components", "motion.ts"), "utf8");
  assert.doesNotMatch(motion, /el\.textContent = final/); // replacing the text at the end would make a live region speak twice
  assert.match(motion, /moving\.remove\(\); real\.removeAttribute\("class"\);/);
});

test("progress messages go to a status line, never to a red alert box", async () => {
  for (const file of await files(ui, ".ts")) {
    const src = await readFile(file, "utf8");
    assert.doesNotMatch(src, /(box|err|errorBox|error)\.textContent = "[^"]*…"/, path.relative(ui, file));
  }
  assert.match(await readFile(path.join(ui, "views", "courses.ts"), "utf8"), /role="status" data-transfer-busy/);
});

test("a finished lesson's background has no ripples and shows only at the top of the page", async () => {
  const stage = await readFile(path.join(ui, "effects", "stage.ts"), "utf8");
  assert.match(stage, /if \(finished\) return;\n  \/\/ Only the bare page ripples/); // clicks
  assert.match(stage, /if \(!bg \|\| finished \|\| !motionOK\(\)\) return;\n  ripples\.push/); // fxRipple
  assert.match(stage, /if \(finished\) setAway\(scrollY > AT_TOP\)/);
  assert.match(stage, /if \(running \|\| away \|\|/); // moving the pointer does not start it again while it is hidden
  const bg = await readFile(path.join(ui, "effects", "page-background.ts"), "utf8");
  assert.equal(bg.match(/fxFinished\(/g)?.length, 2); // finished lessons and finished bonus labs
  assert.match(await readFile(path.join(ui, "styles", "background.css"), "utf8"), /#fx\.away\{opacity:0/);
});

test("the button for finds is opt-in, and without it a missed find makes room for the next", async () => {
  const a11y = await readFile(path.join(ui, "components", "accessibility.ts"), "utf8");
  assert.match(a11y, /stored\("find-button", false, true\)/); // off until asked for
  assert.match(a11y, /wanted \|\| !motionOK\(\)/); // but never missing when there is no glint to click
  assert.match(a11y, /box\.showModal\(\)/); // a real modal: focus stays inside, Escape closes it
  assert.match(await readFile(path.join(ui, "main.ts"), "utf8"), /askOnFirstLaunch\(\)/);
  assert.match(await readFile(path.join(ui, "views", "settings.ts"), "utf8"), /accessibilityCard\(\)/);
  assert.match(await readFile(path.join(ui, "components", "rank.ts"), "utf8"), /findWaiting\(\) && findButtons\(\)/);
  assert.match(await readFile(path.join(ui, "effects", "stage.ts"), "utf8"), /findTimer = setTimeout\(missed, FIND_MS\)/);
});

test("the console behind a lab being built is a show: hidden from screen readers, still without motion, no fake progress", async () => {
  const text = await readFile(path.join(ui, "components", "build-console.ts"), "utf8");
  assert.match(text, /if \(!motionOK\(\)\) return/);
  assert.match(text, /!box\.isConnected \|\| !motionOK\(\)/); // stops when the page changes or motion is switched off
  assert.doesNotMatch(text, /innerHTML|\d%/); // lesson and gap names go in as text
  const bonus = await readFile(path.join(ui, "views", "bonus.ts"), "utf8");
  assert.match(bonus, /class="buildconsole" aria-hidden="true"/);
  assert.match(bonus, /waitClock\(status/); // the honest line stays
});

test("only one tooltip shows at a time", async () => {
  const tip = await readFile(path.join(ui, "styles", "components", "tooltip.css"), "utf8");
  assert.match(tip, /body:has\(:is\(\.has-ctip,nav a,\.navtoggle\):hover\)[^{]*:not\(:hover\) > \.ctip\{opacity:0;visibility:hidden;transition:none\}/);
});
