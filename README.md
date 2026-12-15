# Course Studio

An app that builds a course for one person and then teaches it. You describe yourself, what you want to learn and why. It researches the field, plans a course, has the plan reviewed twice by separate AI agents, and writes your lessons one at a time, with a look that fits the subject.

It comes with its first course: from web developer to security practitioner, 244 sessions of about 2.5 hours, in 14 phases. That plan is in [ROADMAP.md](ROADMAP.md).

## Run it

Needs Node 24 or newer. Nothing to install.

```bash
npm start
```

Then open http://localhost:4310.

On a Mac with Apple's command line tools, you can also build a desktop app. It ends up in `build/`.

```bash
npm run build:mac
```

The desktop app keeps its own library of courses. To use this folder in it, choose File, Open Course Folder. Windows and Linux windows are planned; [platforms/README.md](platforms/README.md) describes what one has to do.

## Create a course

1. Open **Settings** and connect an AI (see below).
2. Open **Courses**, then **Create a course**. Write a few sentences about yourself, your goal, your reason and your weekly hours. You may get up to four questions back.
3. Wait. The app researches the subject on the web, drafts a plan, has two separate reviewers check it, improves it, and has two new reviewers check the result. Finished steps are saved, so you can close the app and continue later.
4. Read the plan, what the reviews changed and the sources. Accept it, or say what you want different.
5. On **Today**, choose **Write this session** whenever you are ready for the next one. A second agent checks its facts and answer keys first.

## Connect an AI

| Engine | For | Cost |
|---|---|---|
| Anthropic API with your own key | Everyone | Anthropic bills you for what you use |
| The `claude` command | People who already use [Claude Code](https://claude.com/claude-code) in a terminal | Counts toward that account |

In the Mac app, enter the key under Settings in the app menu; it is kept in your Keychain. With `npm start`, set `ANTHROPIC_API_KEY` in the environment. If the `claude` command is installed somewhere unusual, set `COURSE_CLAUDE_BIN=/path/to/claude`. The AI never gets access to your files or a terminal. The Settings page shows an estimate of what was used.

## How a session works

This describes the security course with an AI mentor in Claude Code. In any course you can also stay in the app: it writes the sessions and reviews your work itself. The same guide is in the app under **How it works**.

**Starting**

1. Run `npm start` and open the **Today** screen. It shows your next session and its checklist.
2. Open this folder in Claude Code and say **"start the next session"**.
3. The mentor reads your progress, writes the lesson and sets any exercises. They appear in the tracker.

Session 1's lesson is already written, so you can open it from the Today screen straight away.

**During**

1. If the Today screen shows review cards, clear those first. They are topics you missed earlier, coming back after 3, 7, 21 and 60 days until you have them right four times in a row.
2. Read the lesson in the tracker and answer its exercises where they appear: written answers, predictions, calculations, classifying, ordering, finding the flawed line. You say how sure you are before sending. A miss on a written answer gets you a new explanation and a follow-up question; after three misses the solution is shown. Instant-check exercises show the solution after two misses. Pasted output and lab flags are never shown.
3. Ask the mentor anything in the chat.
4. Save your code and write-ups under `my/work/`. The mentor reviews them there.

**Ending**

1. Tell the mentor you are done and roughly how long it took.
2. An Understand session logs itself when every exercise in its lesson is finished, and the Today screen asks how long it really took. Build, Break and checkpoint sessions are closed by the mentor, who reviews your work first. The mentor also records notes, knowledge gaps, grades and portfolio items.
3. The tracker shows what comes next.

| Kind of session | What you do |
|---|---|
| **Understand** | Clear your review cards, read the lesson and answer its exercises, read one primary source, explain the topic back |
| **Build** | Build to a specification yourself; hints come in small steps; the mentor reviews it |
| **Break and review** | Attack a lab target, write up the flaw and the fix, take a closing quiz |

Progress is counted in sessions, not dates. A session is a unit of content planned for about 2.5 hours; log the hours it really took. A long day can cover several sessions, a short evening covers part of one, and the tracker forecasts your finish date from your real pace.

## What is shared and what is private

| Folder | What it holds | Shared |
|---|---|---|
| `course/` | The plan, lessons, exercises | Yes |
| `core/` | The app without a front end: courses, progress, planner, lessons, AI | Yes |
| `server/`, `ui/` | The local server and the screens | Yes |
| `platforms/` | One thin window per system | Yes |
| `my/` | Your progress, answers, write-ups and code, and the courses you create (`my/courses/`) | No, excluded from Git |

If you received this course from someone else, you start with an empty `my/` folder. The tracker creates it on first run and you begin at session 1. In your first session the mentor asks about your background and goals and saves them in `my/profile.md`, so the teaching fits you.

## Without a mentor

Connect an AI in Settings. **Write this session** then prepares the next lesson, and the work of Build, Break and checkpoint sessions is handed in at the bottom of its page. Accepted work closes the session. Without any AI you can still read the lessons that exist, answer the instant-check exercises and log sessions yourself.

## Read lessons in the tracker, not in the folder

The files in `course/lessons/` contain every answer, rubric and hint, because the tracker checks your answers on your own computer. The tracker never sends them to the page. Opening the files yourself spoils the exercises.

## What you need

- Node 24 or newer. There is nothing to install: `npm start` runs the tracker as it is.
- A macOS or Linux shell with `curl` (on Windows, use WSL).
- An AI connection for assessed answers and new lessons, and Claude Code if you want the mentor in chat.

## Following along from a copy

New lessons are published in this repository by the course owner. Get them with `git pull`. If you reach a session whose lesson does not exist yet, the app can write one for you in `my/written/`, which never conflicts. A mentor in Claude Code writes it locally in `course/` instead; then, before your next `git pull`, set those local changes aside with `git stash`, or the two versions will conflict.

The mentor's own instructions are in [course/MENTOR.md](course/MENTOR.md).

## Change the app

No framework, no packages and no build step. Settings and limits are in [core/config.ts](core/config.ts), colors and fonts in `ui/styles/tokens.css` and `ui/themes/`. Run the tests with:

```bash
npm test
```
