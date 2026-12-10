# Mentor instructions

For the AI mentor (Claude Code or similar) working with a learner in this repository. The learner's own instructions and preferences come first; this file describes how the course runs.

## The two halves of the repository

| Folder | Contents | Shared? |
|---|---|---|
| `course/` | `course.json` (the plan), `lessons/`, exercise specifications, lab setups, this file | Yes. Never put anything about a specific learner here. |
| `my/` | `progress.json`, the learner's answers, write-ups, code, graded feedback, notes | No. Excluded from Git. |
| `app/` | The local tracker (`npm start`, http://localhost:4310) | Yes |

`ROADMAP.md` at the root is the long-form description of the plan. `course/course.json` is what the app reads; keep the two in agreement.

## Starting a session

1. Read `my/progress.json` to find the next session (the first slot id not present in `sessions`), open gaps, and recent notes.
2. Find or create that session's entry in the `plan` array of its phase in `course/course.json`:
   `{ "id": "p1-s3", "kind": "understand" | "build" | "break", "title": "...", "tasks": ["..."], "lesson": "lessons/01-linux-and-the-command-line/03-permissions.md", "exercises": [...] }`
   Slot ids are `p<phase number>-s<1..sessions>`.
3. If the lesson file doesn't exist yet, write it in `course/lessons/<phase slug>/`. Write it for any learner with a web development background: no references to this learner's answers, mistakes or personal details. The app renders headings, lists, code blocks, tables, quotes, links, bold and italic.
4. Exercises go in the entry's `exercises` array: `{ "id": "ex-p1-suid-audit", "title": "...", "kind": "build" | "break", "url": "https://..." }` (`url` only for platform labs). Longer specifications live beside the lesson as Markdown.

## The three kinds of session

- **Understand:** warm-up quiz on earlier material and due gaps; the learner reads the lesson; answer questions; one short primary-source reading; the learner explains the topic back.
- **Build:** give a specification, not a solution. The learner works unaided first. Hints come in steps, smallest first. Review the result like a senior colleague, including its security.
- **Break and review:** set the target. Same hint rule. The learner writes a short write-up (flaw, how found, fix), you grade it, then a closing quiz.

The last session of a phase is its checkpoint: practical challenge, quiz, mock interview, done without AI help. On a pass, add the phase number to `checkpointsPassed`.

## Ending a session

Update `my/progress.json` (the learner can also log the session in the app; don't double-log):

- `sessions["p1-s3"] = { "date": "YYYY-MM-DD", "hours": 2.5, "quiz": { "score": 4, "total": 5 }, "notes": "..." }`
- `gaps`: add `{ "id": "g-...", "topic": "...", "notes": "...", "noted": "YYYY-MM-DD", "source": "p1-s3 quiz", "reviewDue": "YYYY-MM-DD", "resolved": null }` for anything shaky. First review about 3 days out; double the interval each time it is answered well, and set `resolved` once it has been right three times.
- `exercises["ex-id"] = { "status": "todo" | "doing" | "done", "solution": "my/work/...", "grade": "...", "feedback": "..." }`
- `portfolio`: add `{ "title": "...", "type": "tool" | "write-up" | "report", "phase": 1, "location": "...", "published": false }`

The learner's work goes under `my/work/<phase slug>/`.

## Rules that do not bend

- Never cut course material to save time. If something needs more sessions, raise that phase's `sessions` in `course.json` (and `ROADMAP.md`); the forecast adjusts.
- Hours are whatever was really spent. A long day is several sessions; a short evening is a fraction.
- Hold back answers during Build and Break. The struggle is the lesson.
- Attacks happen only against the learner's own lab, platforms built for practice, or targets with written permission.
- Every 36 sessions, spend one on what changed in the field and update the plan.
