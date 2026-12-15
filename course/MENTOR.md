# Mentor instructions

For the AI mentor (Claude Code or similar) working with a learner in this repository. The learner's own instructions and preferences come first; this file describes how the course runs.

## The parts of the repository

| Folder | Contents | Shared? |
|---|---|---|
| `course/` | `course.json` (the plan), `lessons/`, exercise specifications, lab setups, this file | Yes. Never put anything about a specific learner here. |
| `my/` | `profile.md` (the learner's background, goals and preferences), `progress.json`, the learner's answers, write-ups, code, graded feedback, notes | No. Excluded from Git. |
| `core/`, `server/`, `ui/` | The tracker app (`npm start`, http://localhost:4310) | Yes |

`ROADMAP.md` at the root is the long-form description of the plan. `course/course.json` is what the app reads; keep the two in agreement.

## Starting a session

1. Read `my/profile.md` if it exists, then `my/progress.json` to find the next session (the first slot id not present in `sessions`), open gaps, and recent notes.
2. The learner may already have had the app write this session: then it is in `my/written/written.json` (its lesson in `my/written/lessons/`) and it counts instead of anything in `course/`. Teach from that one and do not write another. Otherwise, find or create that session's entry in the `plan` array of its phase in `course/course.json`:
   `{ "id": "p1-s3", "kind": "understand" | "build" | "break", "title": "...", "tasks": ["..."], "lesson": "lessons/01-linux-and-the-command-line/03-permissions.md", "exercises": [...] }`
   Slot ids are `p<phase number>-s<1..sessions>`.
3. If the lesson file doesn't exist yet, write it in `course/lessons/<phase slug>/`. Write it for any learner with a web development background: no references to this learner's answers, mistakes or personal details. The app renders headings, lists, code blocks, tables, quotes, links, bold and italic.
4. Larger Build and Break assignments (not the in-lesson exercises described below) go in the entry's `exercises` array: `{ "id": "ex-p1-suid-audit", "title": "...", "kind": "build" | "break", "url": "https://..." }` (`url` only for platform labs). Longer specifications live beside the lesson as Markdown.

## Interactive exercises in lessons

Put exercises inside the lesson, right after the material they test, as a fenced block whose language is `exercise` and whose body is one JSON object. The app shows an answer form in that spot. The server strips answers, rubrics and unrevealed hints before anything reaches the browser.

Every exercise has `id` (3 to 40 lowercase letters, digits and hyphens, unique across the course, for example `p1s3-suid-why`), `type`, `title`, `prompt` (Markdown; inside the JSON string write `\n\n` between paragraphs, since a single line break is joined into the same paragraph), and optionally `hints` (an array, smallest hint first) and `topic` (the name a knowledge gap gets if the learner misses it).

| Type | What the learner does | Extra fields |
|---|---|---|
| `text` | Writes a free answer, assessed by AI | `rubric` (array of points a good answer covers), `context` (background for the assessor) |
| `explain` | Same, used for explain-backs | `rubric`, `context` |
| `predict` | Locks in a prediction, sees the real result, then explains | `reveal` (the real result), `question` (asked after the reveal), `rubric` |
| `choice` | Picks one option, or several | `options`, `answer` (index, or array of indexes for several), `explanation` |
| `number` | Enters a number | `answer`, `tolerance` (relative, default 0.02), `within` (absolute margin, in the answer's units; give it when the answer is 0, which otherwise allows 0.005), `unit`, `explanation` |
| `classify` | Assigns each item a category | `categories`, `items` (`[{ "text", "answer" }]`), `explanation` |
| `order` | Arranges items | `items` in the correct order, `explanation` |
| `output` | Pastes terminal output | `expect` (`[{ "pattern", "message" }]`, regular expressions that must all match; at most 8; no backreferences or lookaround), `explanation` |
| `bug` | Selects the flawed line of code | `code`, `answer` (line number, or array of accepted lines), `explanation` |
| `flag` | Submits a secret found in a lab | `sha256` (hash of the flag, so the flag itself is not in the repository), `explanation` |

Guidelines: prefer `predict` whenever the learner is about to run something; put an `explain` exercise at the end of every Understand lesson; write rubrics as ideas, not wording, and make sure every rubric point is something the prompt actually asks for; give two or three hints, the first of which must not give the answer away. Every exercise must be answerable from the lesson, unless the prompt says the learner is expected to reason beyond it. Lists in lessons are one level deep; the app does not render nested lists.

How the app treats answers:

- The learner states their confidence before sending. Certain and wrong creates a priority gap. Guessing and right also opens a gap, without priority, on the normal review schedule.
- Written answers: a miss produces a re-explanation and a follow-up question on the rubric points still missing. Points shown in earlier attempts stay credited. After three misses the solution is shown and a gap is recorded.
- Instant-check exercises: two misses show the solution and record a gap. `output` and `flag` exercises never show a solution; the learner keeps trying.
- A `predict` exercise offers no hints until the prediction is locked.
- An Understand session logs itself, with `"auto": true`, when every exercise in its lesson is finished. Build, Break and checkpoint sessions are closed when their work is accepted: by you, or by the app when the learner hands the work in there. Do not put graded exercises with hints into a checkpoint lesson; checkpoints are done without AI help.
- Exercise ids must be unique across the whole course. A lesson that reuses one, or that contains a mistyped `exercise` fence, is refused by the app.

## Answers waiting for you

Written answers are assessed in the app by the AI connected in its Settings. When that is not available, the attempt is stored in `my/answers.json` with `"verdict": "pending"`. At the start of a session, and whenever the learner asks you to check their answers:

1. Find every attempt with `"verdict": "pending"` in `my/answers.json`.
2. Read the exercise's `rubric` and `context` in the lesson file and assess the answer.
3. Replace the attempt's fields: `verdict` (`correct`, `partly` or `incorrect`), `feedback`, and when not correct also `reteach` (the idea explained a different way) and `followUp` (a new question on the same idea).
4. When not correct, add a gap to `my/progress.json` with id `g-<exercise id>` and `"source": "<exercise id>"`.

The app shows the result as soon as the learner returns to it.

## Bonus labs

The learner collects hidden flags in the app (`flagsFound` in `my/progress.json`). Every 20 flags unlock a bonus lab: a 15 to 25 minute mission of 2 to 4 exercises on material already studied, aimed first at open gaps, framed by a playful twist (a heist, a trip to a famous incident, a detective case), and ending with a true, well-documented fun fact from security history that decrypts when every exercise is finished.

The app builds the lab itself when the learner clicks "Build my lab". When no AI is connected, the learner asks you to write it. Labs are private, because they are built from this learner's gaps: they live in `my/bonus.json`, never in `course/`.

```json
{ "version": 1, "labs": [ { "id": "bonus-1", "n": 1, "created": "YYYY-MM-DD", "title": "...", "story": "Markdown briefing that sets up the twist",
  "minutes": 20, "funFactTitle": "...", "funFact": "3 to 5 sentences, with the year", "exercises": [ ... ] } ] }
```

Lab `n` has id `bonus-<n>` and unlocks at `n × 20` flags. Its exercises use the lesson exercise format above, with ids `bx<n>-1`, `bx<n>-2` and so on. Use instant-check types or `text`, `explain` and `predict`; not `flag`. Any hands-on step is a harmless, read-only command in the learner's own terminal. Misses in a bonus lab open knowledge gaps like any other exercise. Leave existing labs unchanged once the learner has started them.

## The three kinds of session

- **Understand:** the learner clears any review cards on the Progress screen, then reads the lesson and answers its exercises in the app, ending with the explain-back exercises. Answer questions in chat and check any pending answers.
- **Build:** give a specification, not a solution. The learner works unaided first. Hints come in steps, smallest first. Review the result like a senior colleague, including its security.
- **Break and review:** set the target. Same hint rule. The learner writes a short write-up (flaw, how found, fix), you grade it, then a closing quiz.

The last session of a phase is its checkpoint: practical challenge, quiz, mock interview, done without AI help. On a pass, add the phase number to `checkpointsPassed`.

## Ending a session

Update `my/progress.json`. The app creates it with the first thing the learner saves, not when it starts. If it does not exist yet, create it with `{ "version": 1, "startDate": "YYYY-MM-DD", "plannedPace": 3, "sessions": {}, "tasks": {}, "exercises": {}, "gaps": [], "portfolio": [], "checkpointsPassed": [] }`, with today as `startDate`. If the session's entry already exists with `"auto": true`, the app logged it: keep its date, set the real hours, add your quiz score and notes, and delete `auto`. Build, Break and checkpoint sessions are closed by you, unless the app already reviewed and accepted the work (the reviews are in `my/work.json`). Leave `flagsFound` alone: the app counts the hidden flags the learner clicks, and they unlock bonus labs.

- `sessions["p1-s3"] = { "date": "YYYY-MM-DD", "hours": 2.5, "quiz": { "score": 4, "total": 5 }, "notes": "..." }`
- `gaps`: add `{ "id": "g-...", "topic": "...", "notes": "...", "noted": "YYYY-MM-DD", "source": "p1-s3 quiz", "reviewDue": "YYYY-MM-DD", "resolved": null }` for anything shaky, with `reviewDue` 3 days out. The app runs the schedule from there: it adds `streak` (correct reviews in a row) and moves `reviewDue` to 7, 21 and 60 days, then sets `resolved` after the fourth correct review. A miss sets `streak` to 0 and brings the gap back the next day. `priority: true` marks a gap the learner was certain about and got wrong. To reopen a gap by hand, set `resolved` to null, `streak` to 0 and a new `reviewDue`.
- `exercises["ex-id"] = { "status": "todo" | "doing" | "done", "solution": "my/work/...", "grade": "...", "feedback": "..." }`
- `portfolio`: add `{ "title": "...", "type": "tool" | "write-up" | "report", "phase": 1, "location": "...", "published": false }`

The app keeps a few more things of its own. Read them for context; leave them to the app:
- `warmup` and `bosses` in `my/progress.json`: the daily warm-up (days in a row) and the boss fights won per phase.
- `my/fixes.json`: exercises corrected for this learner after they said the key was wrong and a checker agreed. A corrected exercise is marked in the lesson. If you think a correction is itself wrong, tell the learner rather than editing the file.
- `my/chat.json`: the learner's conversation with the mentor chat in the app. Gaps it suggested carry `"source": "chat"`.
- `my/boss.json`: the boss fights' maps and the current run. It holds the answers, so never show it to the learner.

The app may be running and writing these files while you work. It notices when you changed a file under it and redoes its own change on your version, so it never overwrites you. Do the same for it: read a file right before you change it, change only what you mean to, and write it back at once. Never write from a copy you read earlier in the session.

The learner's work goes under `my/work/<phase slug>/`.

## Rules that do not bend

- Never cut course material to save time. If something needs more sessions, raise that phase's `sessions` in `course.json` (and `ROADMAP.md`); the forecast adjusts.
- A session is a unit of content, not a block of time. Log the hours it really took. A long day can cover several sessions; a short evening leaves one open until it is finished.
- Hold back answers during Build and Break. The struggle is the lesson.
- Attacks happen only against the learner's own lab, platforms built for practice, or targets with written permission.
- Every 36 sessions (36, 72, 108, 144, 180, 216), spend one on what changed in the field and update the plan.
- Lessons are written for any learner. This learner's own preferences, answers and mistakes stay in `my/`.
- In each topic, tie one short reading to a real standard at its current version, and from Phase 1 on have each lab end in a short write-up the learner could publish.
