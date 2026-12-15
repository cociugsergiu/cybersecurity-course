# Contributing

Thank you for looking inside. Course Studio is first a calm, game-like place to learn cybersecurity, and second an engine that can plan and teach a course on any subject. Its interface was made for its author's own pleasure, so the look is personal; fixes, lessons and ideas are very welcome, and so is a fork with a style of your own.

This guide is for anyone who wants to:

- fix a bug or improve the app (`core/`, `server/`, `ui/`),
- correct or improve the security course (`course/`),
- write a course pack for another subject,
- restyle the app in a fork.

If you only want to report something, see [Reporting bugs and giving lesson feedback](#reporting-bugs-and-giving-lesson-feedback).

## Principles

- **No dependencies.** The app uses Node's standard library and the browser, nothing else. `package.json` has no `dependencies` or `devDependencies`, and a test keeps it that way. The one exception is tooling: `npm run typecheck` installs a pinned TypeScript into `tools/typecheck/node_modules`, which the app never imports.
- **No build step.** Node 24 runs the `.ts` files directly. The page's scripts are TypeScript on disk too; `server/static.ts` strips their types as it sends them. What you edit is what runs.
- **Local-first.** Everything lives in files on the learner's computer. The server listens on 127.0.0.1 only. The only things that leave the machine are AI requests, made when a feature that needs them runs, and browser speech when the learner turns it on.
- **Untrusted by default.** Course files can come from strangers, and AI replies can say anything. Both are checked before they are used, saved or shown. See the [security checklist](#security-checklist).
- **Accessible.** Keyboard, screen reader and reduced motion all work, and tests hold the rules. See the [accessibility checklist](#accessibility-checklist).
- **Plain, friendly copy.** Short sentences and everyday words. Say what happens and what to do next. One verb per action (log, check, remove), one date format everywhere, no blame in error messages.
- **Nothing personal in shared files.** The learner's data lives in `my/`, which is excluded from Git. Never commit it, never read it in a test, never paste it into an issue.

## Architecture

```
server/  ──▶  core/app.ts  ──▶  core/domain/    what a course is: plan, exercises, answers, progress, reviews
  │                        ──▶  core/storage/   JSON files: courses, settings, backups
  │                        ──▶  core/ai/        the two AI engines, reply shapes, fences, cost estimates
  │                        ──▶  core/lessons/   writing sessions, reviewing work, disputes, boss fights
  │                        ──▶  core/planner/   making a new course
  │                        ──▶  core/mentor/    the chat
  └── static.ts  ──▶  ui/   (types stripped on the way out)
```

### The folders

| Folder | What is in it |
|---|---|
| `server/` | `main.ts` starts the server and reads the environment. `http.ts` is the guard every request passes (Host header, origin, JSON only, body size, security headers) and the one way a response leaves. `routes.ts` matches `/api/<action>` to a handler and is the one place that switches off the actions of disabled features. `routes/app.ts` has app-wide actions (settings, courses, planner), `routes/course.ts` the actions of the open course. `static.ts` serves `ui/`. `code-version.ts` notices when the code on disk changed, so the page can ask for a restart. |
| `core/` | The app without a front end: give `createApp()` a course folder, a data folder and a key, and it runs every course in them. `config.ts` holds every setting and limit. `app-info.ts` says which optional features are on. `course-state.ts` is what the page receives for the open course. `paths.ts`, `validate.ts` and `errors.ts` are the small helpers everything uses. `types.ts` has the shared types. |
| `core/domain/` | The rules: loading a course (`course.ts`, `pack.ts`, `theme.ts`), reading and checking exercises (`exercises.ts`), answering (`answers.ts`), progress and gaps (`progress.ts`, `review-brief.ts`), the warm-up, bonus labs, the skill map, dates. |
| `core/storage/` | `files.ts` writes JSON safely (atomic, one change at a time, and redone on top of any edit someone else made meanwhile). `library.ts` lists courses, `space.ts` is one course's files, `settings.ts` settings and spending, `transfer.ts` export and import. |
| `core/ai/` | `engine.ts` is the shared interface. `anthropic-api.ts` and `claude-command.ts` are the two engines; `index.ts` picks one, checks every reply against its schema (`schema.ts`), retries, and counts costs. `fence.ts` wraps untrusted text, `leaks.ts` catches answer keys in replies, `estimate.ts` predicts costs, `assess.ts` grades written answers, `bonus.ts` and `exercise-shape.ts` turn AI-written exercises into the lesson format. |
| `core/lessons/` | `write.ts` writes a session (a writer, a checker, a fix), `index.ts` runs that one at a time per course, `work.ts` reviews handed-in work, `dispute.ts` handles "this is wrong", `boss.ts` builds and plays boss fights. |
| `core/planner/` | Intake, research, a draft, two rounds of two reviewers, the look (`stages.ts`), and turning the result into a course (`plan.ts`). Every finished stage is saved. |
| `core/mentor/` | `chat.ts`, the mentor chat. |
| `ui/app/` | State, routing and talking to the server. `api.ts` (`get`, `call`, `post`) and `state.ts` are plain data: they never touch the page. `router.ts` maps `#address` to a view. `events.ts` catches clicks, typing and forms for the whole page. `theme.ts` dresses the page for the course's style. |
| `ui/components/` | Pieces used by more than one screen: Markdown, exercises, the chat, Hex, the rank, the streak, notices. |
| `ui/views/` | One file per screen. Each returns HTML, or `{ html, mounted }` when it needs to run code after it is on the page. |
| `ui/effects/` | The moving backgrounds, one scene per style. |
| `ui/styles/` | `tokens.css` holds every color, font and radius; the rest only use those names. `components/` has one sheet per part. |
| `ui/themes/` | The other four styles, each a set of token values for light and dark. |
| `course/` | The security course pack: `course.json`, `lessons/`, and `MENTOR.md`, the guide for a mentor in Claude Code. |
| `tests/` | `node:test` tests, a fixture course in `tests/fixtures/course/`, a stand-in for the `claude` command, and the paid evals in `tests/evals/`. |
| `tools/typecheck/` | `npm run typecheck` and its pinned TypeScript. |

The modules in `core/` and `server/` never import each other in a loop, and neither do those in `ui/`; a test checks both. `core/` cannot use `document` or `window`, and `ui/` cannot use Node's globals: the type check keeps them apart.

### What happens on a request

1. The page calls `post("answer", { exercise, answer })` in `ui/app/api.ts`. It sends JSON to `/api/answer` with an `X-Course` header naming the course on screen, so an old tab cannot write into another course.
2. `server/http.ts` checks the Host header (`localhost` or `127.0.0.1` on this port), refuses cross-site requests, and reads at most 128 KB of JSON.
3. `server/routes.ts` finds the handler. Course actions get the course's `Space`: its pack folder and its data folder.
4. The handler only passes the input to `core/`. There the exercise is read from the lesson file on the server, the answer is checked (instant types) or sent to the AI (written types), and the result is saved with `locked()` and `saveJson()`.
5. The reply goes back as JSON. The page receives exercises only through `publicView()`, without answers, rubrics or unrevealed hints.

### Where data lives

| | Pack (shareable) | Data (private) |
|---|---|---|
| The security course | `course/` (or `COURSE_PACK_DIR`) | `my/` (or `COURSE_DATA_DIR`) |
| A created or imported course | `my/courses/<id>/pack/` | `my/courses/<id>/` |

A pack holds `course.json` and lessons. A data folder holds `progress.json`, `answers.json`, `bonus.json`, `fixes.json`, `chat.json`, `boss.json`, `work.json`, and `written/` (sessions the app wrote for this learner). The top data folder also holds the app's own `settings.json`, `usage.json` and `drafts/` (plans being made). Reading never writes: a missing file counts as empty, and the first save creates it.

## Run, test, check

You need Node 24 or newer.

```bash
npm start            # http://localhost:4310; PORT=4000 npm start for another port
npm test             # every test, about two seconds, no network, no AI
npm run typecheck    # strict types for core and server, the page, and the tests
npm run check        # both: run this before every pull request
```

The page's files are read from disk on every request, so a change in `ui/` shows after a reload. A change in `core/` or `server/` needs a restart of `npm start`; the page says so.

`npm run typecheck` installs the pinned TypeScript and Node types into `tools/typecheck/node_modules` the first time, which needs the network once. It checks `tsconfig.json` (core, server), `ui/tsconfig.json` (the page) and `tests/tsconfig.json`.

`npm test` starts the real server on a throwaway copy of the fixture course with a stand-in for the `claude` command (`tests/fixtures/fake-claude`), so it never touches your `my/` folder and never calls an AI.

`npm run eval` runs saved conversations with the real AI (`tests/evals/cases/`) and has a separate judge score them. **It costs money**, or plan usage with the `claude` command. It shows an estimate and asks first, and it never runs in CI. Use it after changing a prompt or a model; `npm run eval -- assess-injection` runs one case, `--save` makes the scores the new baseline.

### TypeScript that Node can run

Node strips types; it does not compile. Only erasable syntax works, and `erasableSyntaxOnly` plus a test enforce it:

- no `enum` (use a `const` object or a union of strings),
- no `namespace`,
- no constructor parameter properties (`constructor(private x: number)`),
- type-only imports use `import type` or `import { type X }` (`verbatimModuleSyntax`).

In `core/` and `server/`, imports end in `.ts`. In `ui/`, they end in `.js`: the browser asks for `x.js`, and the server sends the stripped `x.ts`.

### Coding style

- `.editorconfig`: two spaces, LF line ends, UTF-8, a final newline.
- Comments explain **why**: the reason, the risk, the rule from elsewhere that this code holds to. The code already says what.
- Every limit and switch goes in `core/config.ts`, not in the code that uses it.
- Errors meant for the learner are `AppError(status, message)`, written as a sentence they can act on.
- Keep functions small and files focused. Follow the style of the file you are in.

## How to

### Add a page

1. Write `ui/views/<name>.ts` with a function that returns HTML (escape every value with `esc()` from `ui/components/html.ts`), or `{ html, mounted }`. Start it with `pageHead()`, so it has a title that can take focus.
2. Add one line to the `views` table in `ui/app/router.ts`.
3. If it belongs in the menu, add a link to `ui/index.html`, with an `aria-label` and an icon marked `aria-hidden="true"`. If it belongs to an optional feature, give the link `data-feature="<feature>"`.
4. Put its styles in `ui/styles/components/`, using only the tokens from `tokens.css`, and link the sheet in `ui/index.html`.
5. Handle its clicks and forms in `ui/app/events.ts` through `data-` attributes. No inline `style` or `on…` attributes: the Content-Security-Policy blocks them, and a test looks for them.

### Add a server action

1. Write the function in `core/`, taking a `Space` (for a course action) and the request body, and validating every field of the body.
2. Add one line to `server/routes/course.ts` (`courseGet` or `coursePost`) or, for app-wide actions, `server/routes/app.ts`. Handlers only pass input to `core/` and return what comes back.
3. If it belongs to an optional feature, add it to `FEATURE_OF` in `server/routes.ts`, so switching the feature off removes it. Do not check the switch again in `core/`: the route table is the one place that turns actions on and off.
4. If it can move the learner on, add it to `AHEAD_AFTER`, so the next lesson can be written ahead.
5. Call it from the page with `get("<action>?…")` or `call("<action>", body)` in `ui/app/api.ts`.
6. Add a test in `tests/` that goes through the real server (`start()` in `tests/helpers.ts`).

### Add an optional feature

Give it a section in `core/config.ts` with `enabled`, add it to `features()` in `core/app-info.ts`, map its actions in `FEATURE_OF`, and mark its menu link with `data-feature`. Switched off, it has no routes and no link.

The switch is checked in one place. Over HTTP, `api()` in `server/routes.ts` looks the action up in `FEATURE_OF` and answers 404 "Unknown action" when its feature is off, before any handler runs; the functions in `core/` behind those actions do not check again. If a function of an optional feature is ever called from somewhere that does not go through a route (a background job, a chat action, another core module), that caller asks `featureOn("<feature>")` from `core/app-info.ts` first. Never read `config.<feature>.enabled` to decide whether an action may run.

### Add an exercise type

An exercise type touches every layer, so look at a similar one (`order` or `number`) and follow it through:

1. `core/domain/exercises.ts`: add it to the `Exercise` union and to `TYPES`; its check in `check()`; what the page may see in `publicView()`; and, as it fits, `AI_TYPES` (judged by the AI), `CHECKED_TYPES` (instant, so the warm-up and boss fights can use it), `NO_CONFIDENCE` and `DISPUTABLE`. Validate its fields in `loadLesson()`.
2. `core/ai/exercise-shape.ts`: the fields a model writes it with, and their conversion in `bonusExercise()`, if the AI should be able to write it.
3. `ui/components/exercise.ts`: its name in `TYPE_LABEL`, its form in `exerciseBody()` with every field labelled, and `AI_KINDS` if the AI judges it. `ui/app/exercise-submit.ts`: reading the answer in `collect()`.
4. `course/MENTOR.md`: a row in the exercise table, so a mentor can write it.
5. Tests: that it is checked on the server, that its answer never reaches the page, and that its form is labelled.

### Add or change a style

The five styles are Terminal (the defaults in `ui/styles/tokens.css`), and Manuscript, Studio, Lab and Workshop in `ui/themes/`. A style is:

- a set of token values for light and dark (`:root[data-style=<name>]`),
- a moving background scene in `ui/effects/`,
- an entry in `STYLES` in `ui/app/theme.ts` (scene, hues, icon, glyphs, the words for finds),
- an entry in `STYLES` in `core/domain/theme.ts` (which subjects it suits and what its finds are called), so the planner can choose it.

Keep the contrast rules: text readable on every surface, and field outlines (`--field-line`) at 3:1 or more against both `--bg` and `--surface`, in light and dark. A test checks them for every style. To restyle the whole app in a fork, changing the token values is usually enough.

### Write or change a course pack

A pack is a folder with `course.json` and Markdown lessons. The smallest working example is `tests/fixtures/course/`; the full one is `course/`. Point the app at a pack with `COURSE_PACK_DIR=/path/to/pack npm start`, and keep its learner data apart with `COURSE_DATA_DIR`.

**`course.json`**

- `title`, `subject`, `audience`, `examplesFrom`: who the course is for and where examples come from. `technical: true` allows code and terminal exercises.
- `theme`: `{ "style": "terminal" | "manuscript" | "studio" | "lab" | "workshop", "hue": 0-359, "texture": ["short lines shown in the background"] }`.
- `labels` (`find`, `finds`), `kinds` (names and descriptions of the `understand`, `build` and `break` sessions; the ids are fixed), `ranks` (2 to 30 names of at most 40 characters, one per finished phase), `rules` (up to 6), `portfolioNote`, `lang` (the language the course is written in, a BCP 47 tag such as `en` or `de-DE`; default `en`), `speech.lang` (a BCP 47 tag, for spoken answers).
- `sessionHours`, `defaultPace`, `categories` (`{ id: name }`), `milestones` (`[{ id, afterSession, text }]`).
- `phases`: each has `n`, `id`, `slug`, `category`, `name`, `sessions`, `why`, the topic lists `understand`, `build`, `break`, a `checkpoint` text, and an optional `plan`.
- A `plan` entry: `{ "id": "p1-s3", "kind": "understand", "title": "...", "tasks": ["..."], "lesson": "lessons/<slug>/03-name.md", "exercises": [] }`. Sessions without an entry yet are written when the learner reaches them.

`checkPlan()` in `core/domain/pack.ts` refuses a course that breaks these rules:

- 1 to 100 phases; phase ids match `^[a-z0-9][a-z0-9-]{0,40}$` and are unique.
- Each phase has 1 to 400 sessions, and the whole course at most 400 (`config.planner.maxSessions`).
- A phase's `plan` has no more entries than it has sessions; each entry's id is `<phase id>-s<k>` with `k` from 1 to the phase's sessions.
- A `lesson` is a plain relative path to a `.md` file: no `..`, no leading slash or dot, no backslash.
- An entry may not have an `own` field (only the app marks the sessions it wrote in the learner's folder).

Any other field is filled in with a safe default by `withDefaults()`, so a pack can leave it out. The last session of each phase is its checkpoint.

**Lessons**

Lessons are Markdown: headings, one-level lists, code blocks, tables, quotes, links (http and https only), bold and italic. Everything else is shown as text. Exercises go right after the material they test, as a fenced block whose language is `exercise` and whose body is one JSON object:

````markdown
```exercise
{
  "id": "p1s3-suid-why",
  "type": "choice",
  "title": "Who runs it?",
  "topic": "SUID bit",
  "prompt": "A file has the SUID bit set. Whose rights does it run with?",
  "options": ["The caller's", "The file owner's"],
  "answer": 1,
  "hints": ["Look at what the S stands for."],
  "explanation": "SUID runs the program with its owner's rights."
}
```
````

The rules, from `loadLesson()` in `core/domain/exercises.ts`:

- The fence starts with exactly ```` ```exercise ```` at the start of a line and ends with ```` ``` ```` on its own line. A mistyped fence (`~~~exercise`, a space too many) refuses the lesson, because it would otherwise reach the page with its answers.
- `id` is 3 to 40 lowercase letters, digits or hyphens, unique in the whole course: saved answers are keyed by it.
- `type` is one of `text`, `explain`, `predict`, `speak`, `choice`, `number`, `classify`, `order`, `output`, `bug`, `flag`. The fields each one needs are in the table in [course/MENTOR.md](course/MENTOR.md#interactive-exercises-in-lessons).
- A `bug` answer is line numbers. An `output` exercise has at most 8 `expect` patterns. Each is a regular expression of at most 300 characters with flags from `imsu`, using only literals and escapes, `.`, character classes, `\d \w \s \D \W \S`, `^ $ \b \B`, groups `( )` and `(?: )`, `|`, and `* + ? {n} {n,} {n,m}` (counts up to 1000). Backreferences, lookaround, named groups and `\p` are refused when the lesson loads. Patterns run on a linear-time matcher (core/domain/pattern.ts) that never backtracks. One exercise's patterns together may compile to at most 500 states, so a check stays fast on any answer.
- A `number` exercise accepts an answer within its relative `tolerance` (a share of the answer, default 0.02) or within its absolute margin `within` (same units as the answer, from 0 up to the answer's size or 1), whichever is wider. When the answer is 0 and `within` is not given, the margin is 0.005, so give `within` whenever 0 is the answer and learners may round.
- A `flag` stores only the `sha256` of the flag, so the flag itself is not in the repository.

A lesson that breaks a rule is skipped with a message in the server log, and the rest of the course still loads.

The lesson files hold every answer, so in a pull request that adds lessons, say what you checked (facts, answer keys, that each exercise can be answered from the lesson). Content in `course/` is CC BY-SA 4.0: by contributing it, you agree to release it under that license.

## Tests and CI

Tests use `node:test` and live in `tests/*.test.ts`. Most start the real server on a temporary copy of the code and the fixture course (`start()` in `tests/helpers.ts`) and talk to it over HTTP, the way the page does. Others read the source to hold rules that are easy to break by accident: no dependencies, erasable TypeScript, no import loops, labelled fields, contrast, no inline handlers.

Add a test with every fix and every feature. Write its name as a sentence that says what must stay true.

CI (`.github/workflows/ci.yml`) runs `npm test` and `npm run typecheck` on Node 24 and the newest Node, on every push and pull request, with read-only access and no secrets. It never runs `npm run eval`.

## Security checklist

Read [SECURITY.md](SECURITY.md) for the threat model. In a pull request:

- [ ] Every path built from a course file, a request or an AI reply goes through `inside()` in `core/paths.ts`, or a pattern as strict.
- [ ] Every field of a request body and of an AI reply is checked (`core/validate.ts`, the reply's schema) before it is used.
- [ ] Text from a course file, a web page or the learner reaches the AI only inside a `fence()`.
- [ ] Answers, rubrics, contexts and hints never reach the page: exercises leave the server only through `publicView()`.
- [ ] Everything put into the page is escaped (`esc()`), and course and AI text goes through `ui/components/markdown.ts`.
- [ ] No inline scripts, styles or event handlers; no new external address the page loads from.
- [ ] The server still listens on 127.0.0.1 only, and the guard in `server/http.ts` is unchanged or stricter.
- [ ] The AI gets no new tools. The `claude` command keeps `--safe-mode`, no file tools, and web search only, never fetch.
- [ ] Nothing from `my/` is committed, logged in full, or sent anywhere new.

## Accessibility checklist

- [ ] Everything works with the keyboard alone, with focus visible.
- [ ] A new page starts with `pageHead()`, so focus lands on its title and the window title names it.
- [ ] Every field, select and button has a name a screen reader can read.
- [ ] Headings go in order, and never sit inside a link or a button.
- [ ] Progress messages go to a status line (`role="status"`); only real errors use an alert, right beside their control.
- [ ] Motion: animations stop under reduced motion. Only `ui/components/motion.ts` reads the system preference in script.
- [ ] Colors come from the tokens, keep text readable, and keep field outlines at 3:1 in every style, light and dark.
- [ ] Nothing a learner typed is lost on a redraw or when leaving the page.

## Reporting bugs and giving lesson feedback

Use [GitHub Issues](https://github.com/cociugsergiu/cybersecurity-course/issues/new/choose); there are templates for a bug, for lesson feedback and for an idea.

- **Bugs:** what you did, what happened, what you expected, your Node version, browser and operating system, and which AI engine you use, if any. Include lines from the server log if there are any. Never paste anything from `my/`, an API key, or your answers to other exercises.
- **Lessons:** the session id (the end of the lesson page's address, such as `p3-s12`), the exercise title, and what is wrong: a wrong answer key, an unclear explanation, an outdated fact (with a source), or a lab that does not work. If the key of one exercise is wrong for you, the "Something wrong with this exercise?" button in the app can correct it for you at once; an issue fixes it for everyone.
- **Security problems:** privately, as described in [SECURITY.md](SECURITY.md). Never in a public issue.
