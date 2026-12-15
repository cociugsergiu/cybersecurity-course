// Pre-release polish of the page: contrast of fields and small text in every style, a header that grows, a menu that
// folds away on a phone, headings in order, one date format, one verb per action, and exercise cards without extra
// names or groups. Mostly static checks on the files, plus the few helpers that run without a browser.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { test } from "node:test";

const REPO = path.join(import.meta.dirname, "..");
const ui = (f: string) => readFile(path.join(REPO, "ui", f), "utf8");

// The browser modules import each other as .js; here they are the .ts files. Speech needs a browser: a stand-in.
const hook = `
export async function resolve(spec, ctx, next) {
  if (spec.endsWith("/speech.js")) return { url: "data:text/javascript,export const canSpeak=()=>false;export const micButton=()=>'<button data-mic></button>';", shortCircuit: true };
  if (spec.startsWith(".") && spec.endsWith(".js") && ctx.parentURL?.includes("/ui/")) return next(spec.slice(0, -3) + ".ts", ctx);
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));

// ---- colors ------------------------------------------------------------------------------------------------------
const STYLES: Record<string, string> = { terminal: "styles/tokens.css", lab: "themes/lab.css", manuscript: "themes/manuscript.css", studio: "themes/studio.css", workshop: "themes/workshop.css" };
const varsOf = (block: string) => Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
/** The light block (the first :root rule) and the dark one (the :root rule inside the dark media query). */
function blocks(text: string) {
  const media = text.indexOf("@media (prefers-color-scheme: dark)");
  const light = text.slice(text.indexOf(":root"), media), dark = text.slice(text.indexOf(":root", media));
  const body = (s: string) => s.slice(s.indexOf("{") + 1, s.indexOf("}"));
  return { light: varsOf(body(light)), dark: varsOf(body(dark)) };
}
/** Every style in light and dark, each with what it inherits from the Terminal tokens. */
async function palettes() {
  const base = blocks(await ui(STYLES.terminal));
  const out: [string, Record<string, string>][] = [];
  for (const [name, file] of Object.entries(STYLES)) {
    const own = name === "terminal" ? base : blocks(await ui(file));
    out.push([`${name} light`, { ...base.light, ...own.light }]);
    out.push([`${name} dark`, { ...base.light, ...base.dark, ...own.light, ...own.dark }]);
  }
  return out;
}
const rgb = (h: string) => { const x = h.replace("#", ""); assert.match(x, /^[0-9a-f]{6}$/i, h); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** color-mix(in srgb, a p, b) */
const mix = (a: number[], b: number[], p: number) => a.map((v, i) => Math.round(v * p + b[i] * (1 - p)));

test("fields, selects, checkboxes and radios are outlined at 3:1 or more in every style, light and dark", async () => {
  for (const [name, v] of await palettes()) {
    assert.ok(v["--field-line"], `${name}: no --field-line`);
    const f = rgb(v["--field-line"]);
    assert.ok(ratio(f, rgb(v["--bg"])) >= 3, `${name}: field line on bg ${ratio(f, rgb(v["--bg"])).toFixed(2)}`);
    assert.ok(ratio(f, rgb(v["--surface"])) >= 3, `${name}: field line on surface ${ratio(f, rgb(v["--surface"])).toFixed(2)}`);
  }
  const base = await ui("styles/base.css");
  assert.match(base, /textarea,select\{[^}]*border:1px solid var\(--field-line\)/);
  assert.match(base, /input\[type=checkbox\],input\[type=radio\]\{[^}]*border:1\.5px solid var\(--field-line\)/);
});

test("phase colors stay readable on their own tint, and the Terminal badge's small text is solid and 12px", async () => {
  for (const [name, v] of await palettes()) {
    for (let i = 1; i <= 6; i++) {
      const c = rgb(v[`--c-${i}`]), tint = mix(c, rgb(v["--surface"]), 0.14); // main[data-cat] --accent-soft
      assert.ok(ratio(c, tint) >= 4.5, `${name}: c-${i} on its tint ${ratio(c, tint).toFixed(2)}`);
    }
  }
  const [, light] = (await palettes())[0];
  assert.ok(ratio(rgb(light["--matrix-ink"]), rgb(light["--surface"])) >= 4.5);
  assert.ok(ratio(rgb(light["--matrix-ink"]), rgb(light["--bg"])) >= 4.5);
  const game = await ui("styles/components/game.css");
  for (const cls of ["t-key", "t-priv"]) {
    const rule = game.match(new RegExp(`\\.${cls}\\{[^}]*\\}`))![0];
    assert.ok(Number(/font-size:(\d+)px/.exec(rule)![1]) >= 12, cls);
    assert.match(rule, /color:var\(--matrix-ink\)/, cls);
  }
});

test("every style brings its own circuit color; radii and Hex's colors come from tokens", async () => {
  for (const file of Object.values(STYLES)) {
    const { light, dark } = blocks(await ui(file));
    assert.ok(light["--matrix"] && dark["--matrix"] && light["--matrix-rgb"] && dark["--matrix-rgb"], file);
  }
  assert.doesNotMatch(await ui("styles/components/card.css"), /--matrix:#/);
  assert.doesNotMatch(await ui("styles/components/create.css"), /var\(--matrix\)/); // the password meter uses --ok
  assert.doesNotMatch(await ui("styles/components/practice.css"), /border-radius:[^;}]*\d+px/);
  assert.doesNotMatch(await ui("styles/components/hex.css"), /#[0-9a-f]{3,8}\b|rgba?\(\d/i);
});

test("the page header grows with its text and keeps its text readable over the moving background", async () => {
  const layout = await ui("styles/layout.css");
  const head = layout.match(/\.pagehead\{[^}]*\}/)![0];
  assert.doesNotMatch(head, /[;{]height:/);
  assert.match(head, /min-height:var\(--headh\)/);
  assert.doesNotMatch(layout, /line-clamp|grid-template-rows:20px 38px 44px/);
  assert.doesNotMatch(layout.match(/\.pagehead h1\{[^}]*\}/)![0], /nowrap|ellipsis/);
  const share = Number(/background:color-mix\(in srgb,var\(--surface\) (\d+)%,transparent\)/.exec(head)![1]) / 100;
  for (const [name, v] of await palettes()) {
    const worst = mix(rgb(v["--surface"]), rgb(v["--ink"]), share); // the ink of the background right behind it
    assert.ok(ratio(rgb(v["--muted"]), worst) >= 4.5, `${name}: muted on the header ${ratio(rgb(v["--muted"]), worst).toFixed(2)}`);
  }
});

test("on a phone the menu folds into one button, focus stays clear of it, and Hex shrinks", async () => {
  const layout = await ui("styles/layout.css");
  const phone = layout.slice(layout.indexOf("@media (max-width:760px){\n  :root{--navbar"));
  assert.match(phone, /scroll-padding-top/);
  assert.match(phone, /nav\.open \.navlinks\{display:flex/);
  assert.match(phone, /\.navlinks,nav:is\(:hover,:focus-within\) \.navlinks\{display:none/);
  const html = await ui("index.html");
  assert.match(html, /class="navtoggle" aria-controls="navlinks" aria-expanded="false"[^>]*>.*<span class="nt">Menu<\/span><\/button>/);
  const nav = await ui("components/nav.ts");
  assert.doesNotMatch(nav, /always open/);
  assert.match(nav, /!narrow\.matches && !nav\.classList\.contains\("shut"\)/); // hover and focus do not open it on a phone
  assert.match(nav, /if \(e\.key !== "Escape"\) return;/);
  const hex = await ui("styles/components/hex.css");
  assert.match(hex, /:root\{--hex-launcher:132px\}/);
  assert.match(hex, /@media \(max-width:760px\)\{:root\{--hex-launcher:\d+px\}\}/);
  assert.match(hex, /\.hex-go\{--hex-size:var\(--hex-launcher\)\}/);
  // a tooltip that is not drawn (the menu's, on a phone) does not swallow Escape
  assert.match(await ui("components/rank.ts"), /getClientRects\(\)\.length > 0/);
});

async function viewFiles() {
  const dir = path.join(REPO, "ui", "views");
  const out: [string, string][] = [];
  for (const f of await readdir(dir)) if (f.endsWith(".ts") && f !== "bonus.ts" && f !== "boss.ts") out.push([f, await readFile(path.join(dir, f), "utf8")]);
  return out;
}

test("headings go in order and never sit inside a link or a button", async () => {
  for (const [f, text] of await viewFiles()) {
    assert.doesNotMatch(text, /PHASE/, f); // uppercase comes from CSS
    assert.doesNotMatch(text, /<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<h[1-6]/, `${f}: a heading inside a link`);
    assert.doesNotMatch(text, /<button\b[^>]*>(?:(?!<\/button>)[\s\S])*<h[1-6]/, `${f}: a heading inside a button`);
  }
  for (const f of ["lessons.ts", "roadmap.ts", "collection.ts", "courses.ts"]) assert.doesNotMatch(await ui("views/" + f), /<h3/, f);
  assert.match(await ui("views/courses.ts"), /<h2><button type="button" class="cardlink" data-open-course=/);
  assert.match(await ui("styles/components/roadmap.css"), /\.pnum\{[^}]*text-transform:uppercase/);
});

test("Settings groups the AI choices under a legend and keeps its copy true", async () => {
  const settings = await ui("views/settings.ts");
  assert.match(settings, /<fieldset class="plain engines"><legend>Which AI to use<\/legend>\s*\$\{engine\("auto"/);
  const core = await readFile(path.join(REPO, "core", "storage", "settings.ts"), "utf8");
  const def = Number(/DEFAULT_BUDGET = (\d+)/.exec(core)?.[1] ?? /monthlyBudget: (\d+)/.exec(core)![1]);
  // A new install starts with a limit: the copy says so and shows the real number, and 0 still means none.
  if (def > 0) assert.match(settings, /starts with a small limit[^<]*set 0 for no limit/);
  assert.doesNotMatch(settings, /placeholder="0 = no limit"/);
  assert.match(settings, /value="\$\{esc\(b\.limit\)\}"/);
  // both notes follow a change of the system's motion setting while Settings is open
  assert.match(await ui("components/motion.ts"), /onMotionChange\(\(\) => \{\n\s*document\.querySelectorAll<HTMLElement>\("\[data-motion-card\]"\)/);
  assert.match(await ui("components/hex-motion.ts"), /onMotionChange\(\(\) => document\.querySelectorAll\("\[data-hex-reduced\]"\)/);
});

test("the app has a favicon the server can send", async () => {
  assert.ok(existsSync(path.join(REPO, "ui", "assets", "favicon.svg")));
  assert.match(await ui("assets/favicon.svg"), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(await ui("index.html"), /<link rel="icon" href="assets\/favicon\.svg" type="image\/svg\+xml">/);
  assert.match(await readFile(path.join(REPO, "server", "static.ts"), "utf8"), /"\.svg": "image\/svg\+xml"/);
});

test("copy: the right page names, the real number of finds, no stray spaces, an honest remove", async () => {
  assert.doesNotMatch(await ui("views/gaps.ts"), /on Today/);
  const guide = await ui("views/guide.ts");
  assert.doesNotMatch(guide, /Every 20/);
  assert.match(guide, /Every \$\{perLab\(\)\}/);
  assert.doesNotMatch(await ui("index.html"), /<i><\/i> /);
  const history = await ui("views/history.ts");
  assert.match(history, />Remove from log<\/button>/);
  assert.doesNotMatch(history, />Undo</);
});

test("one friendly date format everywhere", async () => {
  const { friendlyDate } = await import("../ui/views/dates.ts");
  assert.equal(friendlyDate("2026-12-11", "2026-12-16"), "11 Dec");
  assert.equal(friendlyDate("2025-03-02", "2026-12-16"), "2 Mar 2025");
  assert.equal(friendlyDate("", "2026-12-16"), "");
  assert.equal(friendlyDate(null, "2026-12-16"), "");
  assert.equal(friendlyDate("soon", "2026-12-16"), "soon");
  assert.match(friendlyDate("2026-06-01T10:00:00.000Z", "2026-12-16"), /^1 Jun$/);
  for (const f of ["gaps.ts", "history.ts", "settings.ts", "courses.ts"]) assert.match(await ui("views/" + f), /friendlyDate\(/, f);
  assert.doesNotMatch(await ui("views/history.ts"), /esc\(e\.date\)\}<\/td>|esc\(state\.progress\.startDate\)/);
});

test("one verb per action: log, check, remove", async () => {
  const mine = [...(await viewFiles()).map(([, t]) => t), ...(await Promise.all(["components/exercise.ts", "components/review.ts", "components/chat.ts"].map(ui)))].join("\n");
  for (const old of ["Mark session complete", "Send for assessment", "Ask for a check", "Throw it away", ">Undo<", ">Log it<", ">Clear<"]) assert.ok(!mine.includes(old), old);
  assert.match(mine, />Log session<\/button>/);
  assert.match(mine, />Remove plan<\/button>/);
});

test("exercise cards: no hidden name words, no groups inside the card's group, a real column for the body", async () => {
  const { renderExercise, AI_KINDS } = await import("../ui/components/exercise.ts");
  const base = { id: "p1s1-a", title: "Ports", prompt: "Which port?", status: "todo", attempts: [], hints: [], hintCount: 0, draft: "" };
  for (const k of [{ type: "text" }, { type: "number", unit: "ms" }, { type: "flag" }, { type: "choice", options: ["x", "y"], multiple: true }, { type: "classify", items: ["SSH"], categories: ["a"] }]) {
    const html = renderExercise({ ...base, ...k });
    assert.doesNotMatch(html, /\shidden>/, k.type);
    assert.doesNotMatch(html, /role="group"/, k.type);
    assert.match(html, />Check answer<\/button>/, k.type);
  }
  assert.match(renderExercise({ ...base, type: "text" }), /<textarea[^>]*aria-labelledby="ex-p1s1-a-title" aria-describedby="ex-p1s1-a-prompt"/);
  const many = renderExercise({ ...base, type: "choice", options: ["x"], multiple: true });
  assert.match(many, /<input type="checkbox" name="pick" value="0" aria-describedby="ex-p1s1-a-many">/);
  assert.match(renderExercise({ ...base, type: "choice", options: ["x"] }), /role="radiogroup" aria-label="Options"/);
  assert.doesNotMatch(await ui("views/warmup.ts"), /role="group" aria-label="Did you have it\?"/);
  const css = await ui("styles/components/exercise.css");
  assert.doesNotMatch(css, /\.exbody\{display:contents\}/);
  assert.match(css, /\.exbody\{display:flex;flex-direction:column;gap:12px/);
  // the page's copy of the AI-assessed kinds matches core's
  const core = await readFile(path.join(REPO, "core", "domain", "exercises.ts"), "utf8");
  const kinds = JSON.parse(/AI_TYPES = new Set\((\[[^\]]*\])\)/.exec(core)![1]);
  assert.deepEqual([...AI_KINDS].sort(), [...kinds].sort());
});

test("under 600px no rule gives the restart notice a bottom as well as notice.css's top", async () => {
  // Both files: notice.css moves #stale to the top under 600px; hex.css lifts the notices above Hex only above 600px.
  const css = (await ui("styles/components/notice.css")) + (await ui("styles/components/hex.css"));
  const narrowest = (q: string) => { const m = /max-width:(\d+)px/.exec(q); const n = /min-width:(\d+)px/.exec(q); return { max: m ? +m[1] : Infinity, min: n ? +n[1] : 0 }; };
  for (const m of css.matchAll(/@media ([^{]+)\{([^@]*?\}\s*)\}/g)) {
    const { min } = narrowest(m[1]);
    if (min > 600) continue; // never reaches phones under 600px
    for (const rule of m[2].matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (/#stale\b/.test(rule[1]) && /(^|;)\s*bottom:/.test(rule[2])) assert.match(rule[2], /bottom:auto/, `#stale gets a bottom under 600px: ${rule[0].trim()}`);
    }
  }
  assert.match(await ui("styles/components/hex.css"), /@media \(min-width:601px\) and \(max-width:760px\)\{\n\s*:where\(body:has\(\.chattoggle:not\(\[hidden\]\)\)\) #budget/);
  assert.doesNotMatch(await ui("styles/components/create.css"), /button\.card\.excard/); // course cards are no longer buttons
});
