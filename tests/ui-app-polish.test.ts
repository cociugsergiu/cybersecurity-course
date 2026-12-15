// The page's own polish: waits on the AI that end (timeouts and Cancel), errors shown where they happen, drafts that
// say whether they were saved, the sanitizer every AI-written text passes through, path lines in words, the chat as a
// real dialog on phones, notices that do not overlap, and what counts as unsaved when leaving a lesson.
// The page's helpers run here against a small stand-in for the DOM, so what they do is tested, not how they are spelled.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import { test } from "node:test";

// The browser modules import each other as .js; here they are the .ts files. api.ts imports nothing of the page.
const hook = `
export async function resolve(spec, ctx, next) {
  if (spec.startsWith(".") && spec.endsWith(".js") && ctx.parentURL?.includes("/ui/")) return next(spec.slice(0, -3) + ".ts", ctx);
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));

// ---- A small DOM: elements in a tree, simple selectors, focus that falls back to <body> like a browser's --------------
type Sel = { tag?: string; classes: string[]; attrs: [string, string | null][] };
const parseSel = (sel: string): Sel => {
  const out: Sel = { classes: [], attrs: [] };
  for (const m of sel.matchAll(/^([a-z]+)|\.([\w-]+)|\[([\w-]+)(?:=([\w-]+))?\]/g)) {
    if (m[1]) out.tag = m[1]; else if (m[2]) out.classes.push(m[2]); else out.attrs.push([m[3], m[4] ?? null]);
  }
  return out;
};
class El {
  tagName: string; parent: El | null = null; children: El[] = []; attrs = new Map<string, string>(); textContent = "";
  listeners = new Map<string, (() => void)[]>(); private off = false;
  dataset = new Proxy({} as Record<string, string>, {
    set: (_t, k: string, v) => { this.setAttribute("data-" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()), String(v)); return true; },
    get: (_t, k: string) => this.attrs.get("data-" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())),
  });
  constructor(tag: string) { this.tagName = tag; }
  get className() { return this.attrs.get("class") ?? ""; } set className(v: string) { this.attrs.set("class", v); }
  set type(v: string) { this.attrs.set("type", v); }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  get disabled() { return this.off; }
  set disabled(v: boolean) { this.off = v; if (v && doc.activeElement === this) doc.activeElement = doc.body; } // the focus fixup
  get isConnected(): boolean { let e: El | null = this; while (e) { if (e === doc.body) return true; e = e.parent; } return false; }
  append(...kids: El[]) { for (const k of kids) { k.parent = this; this.children.push(k); } return this; }
  after(node: El) { const p = this.parent!; node.parent = p; p.children.splice(p.children.indexOf(this) + 1, 0, node); }
  remove() { if (!this.parent) return; this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; if (!doc.activeElement.isConnected) doc.activeElement = doc.body; }
  get nextElementSibling(): El | null { const p = this.parent; return p ? p.children[p.children.indexOf(this) + 1] ?? null : null; }
  matches(sel: string): boolean {
    return sel.split(",").some((one) => {
      const s = parseSel(one.trim()), cls = this.className.split(/\s+/);
      return (!s.tag || s.tag === this.tagName) && s.classes.every((c) => cls.includes(c)) && s.attrs.every(([k, v]) => this.attrs.has(k) && (v == null || this.attrs.get(k) === v));
    });
  }
  closest(sel: string): El | null { let e: El | null = this; while (e) { if (e.matches(sel)) return e; e = e.parent; } return null; }
  querySelector(sel: string): El | null {
    const child = sel.match(/^:scope > (.+)$/);
    if (child) return this.children.find((c) => c.matches(child[1])) ?? null;
    for (const c of this.children) { if (c.matches(sel)) return c; const deep = c.querySelector(sel); if (deep) return deep; }
    return null;
  }
  addEventListener(type: string, fn: () => void) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
  click() { if (!this.off) for (const fn of this.listeners.get("click") ?? []) fn(); }
  focus() { if (!this.off && this.isConnected) doc.activeElement = this; }
}
const doc = { body: new El("body"), activeElement: null as unknown as El, createElement: (tag: string) => new El(tag) };
doc.activeElement = doc.body;
const fresh = () => { doc.body.children = []; doc.activeElement = doc.body; };
Object.assign(globalThis, { document: doc, HTMLElement: El });
const el = (tag: string, cls = "", ...kids: El[]) => { const e = new El(tag); if (cls) e.className = cls; return e.append(...kids); };

const { inline, markdown } = await import("../ui/components/markdown.ts");
const { crumbLabel } = await import("../ui/components/html.ts");
const { timeoutFor, failedWait, elapsed, cancellable, showError, SERVER, PURPOSE, STOPPED, TIMED_OUT, NO_SERVER } = await import("../ui/app/wait.ts");
const { autosave, cancelSave, RETRY_WAIT } = await import("../ui/app/autosave.ts");
const { either } = await import("../ui/app/api.ts");
const { config } = await import("../core/config.ts");
const ui = (file: string) => readFile(new URL("../ui/" + file, import.meta.url), "utf8");

test("the page's copy of the server's AI limits matches core/config.ts", () => {
  assert.equal(SERVER.attempts, config.ai.attempts);
  for (const [purpose, seconds] of Object.entries(SERVER.timeout)) assert.equal(seconds, (config.ai.timeout as Record<string, number>)[purpose], purpose);
});

test("a wait on the AI always ends, and never before the server could give up on every try", () => {
  const server = config.ai.timeout as Record<string, number>;
  const pairs: [string, string][] = [["answer", "assess"], ["review", "assess"], ["dispute", "dispute"], ["workSubmit", "work"], ["bonusCreate", "bonus"], ["bossBuild", "boss"], ["chatSend", "chat"]];
  for (const [action, purpose] of pairs) {
    assert.equal(PURPOSE[action], purpose, action);
    assert.ok(timeoutFor(action) > config.ai.attempts * server[purpose] * 1000, action); // every try at its full limit, and more
    assert.ok(timeoutFor(action) < 40 * 60_000, action); // and still an end
  }
  for (const quick of ["note", "draft", "workDraft", "task", "pace", "reopen", "gapResolve", "openCourse", "hint", "workHint", "warmupAnswer", "bossAnswer"]) assert.equal(timeoutFor(quick), 60_000, quick);
  assert.ok(timeoutFor("draftCreate") >= server.plan * 1000); // anything unlisted gets a long wait, never a short one
  assert.equal(failedWait(true, false), STOPPED);
  assert.equal(failedWait(false, true), TIMED_OUT);
  assert.equal(failedWait(false, false), NO_SERVER);
  assert.match(STOPPED + TIMED_OUT, /still here/); // both say that what was typed is kept
  assert.equal(elapsed(0), "0:00");
  assert.equal(elapsed(42_400), "0:42");
  assert.equal(elapsed(185_000), "3:05");
});

test("call() gives every request a time limit and tells a stop from a timeout from a missing server", async () => {
  const realFetch = globalThis.fetch, realTimeout = AbortSignal.timeout;
  const { call } = await import("../ui/app/api.ts");
  let seen: AbortSignal | undefined;
  // A fetch that waits until its signal fires, like a slow AI request.
  globalThis.fetch = ((_url: string, init: RequestInit) => new Promise((_r, reject) => {
    seen = init.signal ?? undefined;
    if (seen?.aborted) return reject(new DOMException("aborted", "AbortError"));
    seen?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  })) as typeof fetch;
  try {
    const stop = new AbortController();
    const pending = call("answer", { answer: "x" }, stop.signal);
    stop.abort();
    assert.deepEqual(await pending, { data: null, error: STOPPED });
    assert.ok(seen, "the request carries a signal");
    (AbortSignal as any).timeout = () => AbortSignal.abort(); // the time is up at once
    assert.deepEqual(await call("bossBuild", {}), { data: null, error: TIMED_OUT });
    globalThis.fetch = (() => Promise.reject(new TypeError("connection refused"))) as typeof fetch;
    (AbortSignal as any).timeout = realTimeout;
    assert.deepEqual(await call("note", {}), { data: null, error: NO_SERVER });
  } finally {
    globalThis.fetch = realFetch;
    (AbortSignal as any).timeout = realTimeout;
  }
});

test("Cancel and the time limit both stop a request, also in a browser without AbortSignal.any", async () => {
  const realAny = AbortSignal.any;
  try {
    for (const any of [realAny, undefined]) {
      (AbortSignal as any).any = any;
      const a = new AbortController(), b = new AbortController();
      const one = either(a.signal, b.signal);
      assert.equal(one.aborted, false);
      b.abort();
      assert.equal(one.aborted, true);
      assert.equal(either(AbortSignal.abort(), new AbortController().signal).aborted, true); // already stopped
      const c = new AbortController(), two = either(new AbortController().signal, c.signal);
      c.abort();
      assert.equal(two.aborted, true);
    }
  } finally { (AbortSignal as any).any = realAny; }
});

test("pressing Cancel stops the wait and puts focus back on the control, not on the page", () => {
  fresh();
  const control = el("button");
  doc.body.append(el("form", "", control));
  const wait = cancellable(control as unknown as HTMLElement);
  const cancel = control.nextElementSibling!;
  assert.equal(cancel.textContent, "Cancel");
  (control as any).disabled = true; // the control waits
  cancel.focus();
  cancel.click();
  assert.equal(wait.signal.aborted, true);
  assert.equal(doc.activeElement, doc.body); // disabling the focused Cancel dropped focus, as a browser does
  (control as any).disabled = false;
  wait.done();
  assert.equal(cancel.isConnected, false);
  assert.equal(doc.activeElement, control);

  // A wait that ends by itself while the learner is elsewhere leaves focus where it is.
  const other = el("input");
  doc.body.append(other);
  const again = cancellable(control as unknown as HTMLElement);
  other.focus();
  again.done();
  assert.equal(doc.activeElement, other);
  assert.equal(control.nextElementSibling, null);
});

test("an error shows right beside its control, as an alert, and goes away again", () => {
  fresh();
  // A control with no error line of its own gets one after it (after its label when it sits in one).
  const input = el("input"), label = el("label", "", input), after = el("p");
  doc.body.append(label, after);
  showError(input as unknown as HTMLElement, "That did not work");
  const line = label.nextElementSibling!;
  assert.equal(line.textContent, "That did not work");
  assert.equal(line.getAttribute("role"), "alert");
  showError(input as unknown as HTMLElement, "Still not");
  assert.equal(label.nextElementSibling, line); // the same line again, not a second one
  assert.equal(line.textContent, "Still not");
  showError(input as unknown as HTMLElement, "");
  assert.equal(label.nextElementSibling, after); // cleared: the line is gone
  showError(input as unknown as HTMLElement, null); // nothing to clear
  // A control in a row with its own error line uses that line, and clearing keeps the line.
  const button = el("button"), own = el("span", "error");
  own.setAttribute("role", "alert");
  doc.body.append(el("div", "row", button, own));
  showError(button as unknown as HTMLElement, "Could not save");
  assert.equal(own.textContent, "Could not save");
  assert.equal(button.nextElementSibling, own);
  showError(button as unknown as HTMLElement, "");
  assert.equal(own.textContent, "");
  assert.ok(own.isConnected);
});

test("drafts say whether they were saved, retry, and never land after the text was sent for real", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = () => new Promise((r) => setImmediate(r));
  fresh();
  const field = el("textarea");
  doc.body.append(field);
  const mark = () => field.nextElementSibling!;
  let sent = 0, reply: { error: string | null } = { error: null };
  const send = async () => { sent++; return reply; };

  autosave("k1", field as unknown as HTMLElement, send);
  t.mock.timers.tick(700); await settle();
  assert.equal(sent, 1);
  assert.equal(mark().textContent, "Saved");
  assert.equal(mark().getAttribute("role"), "status"); // a status, not an alert

  reply = { error: "Disk full" };
  autosave("k1", field as unknown as HTMLElement, send);
  t.mock.timers.tick(700); await settle();
  assert.match(mark().textContent, /^Not saved yet\. Trying again/);
  for (let i = 0; i < 4; i++) { t.mock.timers.tick(RETRY_WAIT); await settle(); }
  assert.equal(sent, 6); // the first save of this round and four more tries
  assert.equal(mark().textContent, "Not saved: Disk full. Typing again tries once more.");
  t.mock.timers.tick(RETRY_WAIT * 4); await settle();
  assert.equal(sent, 6); // then it waits for new typing

  // A save on its way when the answer is sent fails afterwards: it must not try again with the old text.
  sent = 0;
  let finish!: (r: { error: string | null }) => void;
  const slow = () => { sent++; return new Promise<{ error: string | null }>((r) => (finish = r)); };
  autosave("k2", field as unknown as HTMLElement, slow);
  t.mock.timers.tick(700); await settle();
  assert.equal(sent, 1);
  const before = mark().textContent;
  cancelSave("k2"); // the answer is sent
  finish({ error: "Server busy" }); await settle();
  t.mock.timers.tick(RETRY_WAIT * 5); await settle();
  assert.equal(sent, 1);
  assert.equal(mark().textContent, before); // no "trying again" either

  // A save still waiting is called off too, and so is one whose field has left the page.
  sent = 0; reply = { error: null };
  autosave("k3", field as unknown as HTMLElement, send);
  cancelSave("k3");
  t.mock.timers.tick(700); await settle();
  assert.equal(sent, 0);
  autosave("k4", field as unknown as HTMLElement, send);
  field.remove();
  t.mock.timers.tick(700); await settle();
  assert.equal(sent, 0);

  // Newer typing replaces an older round: the older one's failure does not schedule a retry of its own.
  doc.body.append(field);
  sent = 0;
  autosave("k5", field as unknown as HTMLElement, slow);
  t.mock.timers.tick(700); await settle();
  const first = finish;
  autosave("k5", field as unknown as HTMLElement, send); // typed again while the first save is on its way
  first({ error: "Server busy" }); await settle();
  t.mock.timers.tick(700); await settle();
  assert.equal(sent, 2);
  assert.equal(mark().textContent, "Saved");
  t.mock.timers.tick(RETRY_WAIT * 5); await settle();
  assert.equal(sent, 2);
});

test("the lesson and the hand-in call off draft saves before sending, and long AI actions can be cancelled", async () => {
  const lesson = await ui("app/exercise-submit.ts"), work = await ui("components/work-form.ts"), bonus = await ui("views/bonus.ts"), boss = await ui("views/boss.ts"), events = await ui("app/events.ts");
  assert.match(lesson, /cancelSave\("d" \+ form\.dataset\.ex\)/);
  assert.match(work, /cancelSave\("work"\)/);
  for (const [name, text, action] of [["exercise-submit", lesson, '"dispute"'], ["work-form", work, '"workSubmit"'], ["bonus", bonus, '"bonusCreate"'], ["boss", boss, '"bossBuild"']] as const) {
    assert.match(text, /cancellable\(/, name);
    assert.match(text, new RegExp(`call\\(${action}[^\\n]*signal\\)`), name);
  }
  for (const text of [bonus, boss]) assert.doesNotMatch(text, /Hiding the answers|Drawing the map|setInterval\((show|tick), 4000\)/); // no made-up steps
  assert.doesNotMatch(events, /[^.\w]alert\(/); // no browser alert boxes
  assert.doesNotMatch(events, /addEventListener\("change", async \(ev\) => \{\s*\}\)/);
  assert.match(events, /autosave\("d" \+ exercise/);
  assert.match(events, /autosave\("n" \+ section/);
  assert.match(work, /autosave\("work"/);
});

test("exercise forms do not ask before leaving a lesson; other forms still do", async () => {
  const view = await ui("app/view.ts");
  assert.match(view, /EXERCISE = "form\[data-form=answer\], form\[data-form=predict\]"/); // dispute, review, gaps, settings still count
});

test("the chat is a modal dialog on a phone and a side panel on a wide screen", async () => {
  const chat = await ui("components/chat.ts"), css = await ui("styles/components/chat.css");
  assert.doesNotMatch(chat, /<aside class="chat" id="chat" role="dialog"/);
  assert.match(chat, /aria-modal/);
  assert.match(chat, /toggleAttribute\("inert", on\)/);
  assert.match(chat, /if \(e\.key === "Escape"\) close\(\)/);
  assert.doesNotMatch(css, /\d(\.\d+)?rem\b/); // px, like the rest of the app
});

test("notices stand clear of the Hex launcher and of the menu bar on a phone", async () => {
  const css = await ui("styles/components/notice.css");
  const phone = css.slice(css.indexOf("@media (max-width:600px)"));
  assert.ok(phone.length > 30);
  assert.match(phone, /#budget\{bottom:calc\(var\(--hex-launcher,72px\) \+ 28px\)\}/); // the launcher's height, from hex.css
  assert.match(phone, /#stale\{top:calc\(var\(--navbar,54px\) \+ 8px\);bottom:auto/); // under the sticky menu bar, not over it
  assert.match(phone, /body:has\(nav\.open\) #stale\{z-index:4\}/); // and under the menu's open list
});

test("spoken answers carry the course's speech language", async () => {
  const lesson = await ui("app/open-lesson.ts");
  assert.match(lesson, /markLanguage\(box, v\);/);
  assert.match(lesson, /\(el\.lang = lang\)/);
});

test("the path line reads in words", () => {
  assert.equal(crumbLabel("phase-2"), "Phase 2");
  assert.equal(crumbLabel("session-4"), "Session 4");
  assert.equal(crumbLabel("lab-12"), "Lab 12");
  assert.equal(crumbLabel("lessons"), "Lessons");
  assert.equal(crumbLabel("warm-up"), "Warm-up");
  assert.equal(crumbLabel("Phase 2"), "Phase 2"); // already in words: unchanged, so old saved paths read the same
});

// ---- markdown.ts: every AI-written and course text is turned into HTML here -----------------------------------------
const tags = (html: string) => [...html.matchAll(/<\/?([a-z0-9]+)/g)].map((m) => m[1]);
const ALLOWED = new Set(["a", "b", "i", "code", "span", "p", "pre", "h1", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "br", "div", "table", "thead", "tbody", "tr", "th", "td"]);

test("markdown escapes everything that is not its own markup", () => {
  const html = markdown(`# <script>alert(1)</script>\n\nA <img src=x onerror=alert(1)> & "quotes" 'too'\n\n- <b onclick=x>item</b>\n\n\`\`\`\n<iframe>\n\`\`\`\n\n> <svg onload=x>\n\n| a | <x> |\n|---|---|\n| <y> | z |`);
  assert.doesNotMatch(html, /<script|<img|<iframe|<svg|<x>|<y>|<[^>]*\son\w+=/); // as text only, never as tags or handlers
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&amp; &quot;quotes&quot; &#39;too&#39;/);
  for (const t of tags(html)) assert.ok(ALLOWED.has(t), t);
});

test("only plain web links become links, never another scheme", () => {
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<b>x</b>", "vbscript:msgbox(1)", "//evil.example/x", "&#106;avascript:alert(1)", "java\tscript:alert(1)", "https:evil.example", "file:///etc/passwd"]) {
    assert.doesNotMatch(inline(`[click](${bad})`), /<a /, bad);
  }
  assert.doesNotMatch(inline("[x](HTTPS://Example.com)"), /<a /); // only the plain lower-case form is a link
  const ok = inline("[the docs](https://example.com/a?b=1&c=2)");
  assert.match(ok, /<a href="https:\/\/example\.com\/a\?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">the docs<\/a>/);
});

test("a link shows the site it goes to, unless its words already are that site", () => {
  assert.match(inline("[read this](https://www.example.org/x?u=me)"), /<\/a> <span class="muted linkhost">\(example\.org\)<\/span>/);
  assert.match(inline("[a](https://sub.evil.test/p)"), /\(sub\.evil\.test\)/);
  assert.doesNotMatch(inline("[example.org](https://example.org)"), /linkhost/);
  assert.doesNotMatch(inline("[https://example.org/](https://example.org/)"), /linkhost/);
  assert.match(inline("[example.org](https://evil.test)"), /\(evil\.test\)/); // words that name another site still show the real one
});

test("nothing breaks out of a link's address or its tags", () => {
  const cases = [
    `[x](https://a.test/"onmouseover="alert(1))`,
    `[x](https://a.test/'onmouseover='alert(1))`,
    "[x](https://a.test/`code`)",
    "[x](https://a.test/(*y*))",
    "**[x](https://a.test/**)**",
    "[**x**](https://a.test) and *[y](https://b.test)*",
    "[`a\"b`](https://a.test)",
    "[x](https://a.test/<script>)",
    "\u0001" + "0\u0001 \u00020\u0002 [x](https://a.test)",
  ];
  for (const c of cases) {
    const html = inline(c);
    // Every attribute is one of ours, and every quoted value holds no quote, no tag and no marker.
    for (const m of html.matchAll(/<([a-z]+)((?:\s[^>]*)?)>/g)) {
      const attrs = m[2].trim();
      if (!attrs) continue;
      assert.match(attrs, /^(href="[^"<>\u0001\u0002]*" target="_blank" rel="noopener noreferrer"|class="muted linkhost")$/, `${c} -> ${html}`);
    }
    assert.doesNotMatch(html, /[\u0001\u0002]/, c);
    assert.doesNotMatch(html, /<script|on\w+="/, c);
    // Tags open and close in order.
    const stack: string[] = [];
    for (const m of html.matchAll(/<(\/?)([a-z]+)[^>]*>/g)) {
      if (!m[1]) stack.push(m[2]);
      else assert.equal(stack.pop(), m[2], `${c} -> ${html}`);
    }
    assert.equal(stack.length, 0, `${c} -> ${html}`);
  }
  assert.match(inline("[**bold** `code`](https://a.test)"), /<a [^>]*><b>bold<\/b> <code>code<\/code><\/a>/);
  assert.equal(inline("`[a](https://a.test)`"), "<code>[a](https://a.test)</code>"); // code is never a link
});

test("very long or hostile input is handled quickly", () => {
  const inputs = [
    "*".repeat(50_000),
    "**a".repeat(20_000),
    "[".repeat(20_000) + "](https://a.test)",
    "[a](https://a.test/" + "(".repeat(20_000),
    "`".repeat(30_001),
    ("x ".repeat(10_000) + "\n").repeat(10),
    "| a |\n|---|\n" + "| b |\n".repeat(5_000),
    "- item\n".repeat(10_000),
  ];
  for (const text of inputs) {
    const t = Date.now();
    const html = markdown(text);
    assert.ok(Date.now() - t < 2000, `slow on ${JSON.stringify(text.slice(0, 20))}`);
    assert.doesNotMatch(html, /<script/);
  }
});
