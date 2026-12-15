# Cybersecurity course

A self-paced course from web developer to security practitioner: 244 sessions of about 2.5 hours, in 14 phases. The full plan is in [ROADMAP.md](ROADMAP.md).

## Run the tracker

Needs Node 24 or newer. Nothing to install.

```bash
npm start
```

Then open http://localhost:4310. The tracker shows your next session, the roadmap with a finish forecast, lessons, exercises, knowledge gaps, history and portfolio.

## How a session works

You study with an AI mentor. The same guide is in the tracker under **How it works**.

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

## Getting written answers assessed in the app

The tracker sends written answers to the Claude Code command line on your own computer and shows the assessment in a few seconds. For that, the `claude` command must be installed and signed in (see [Claude Code](https://claude.com/claude-code) for how to install it). The assessor runs with all of its tools switched off. The lesson page tells you whether the command was found. If it is installed somewhere unusual, start the tracker with `COURSE_CLAUDE_BIN=/path/to/claude npm start`. Assessments use your own Claude account.

Without it, the tracker still saves your answers. Ask the mentor in chat to check them and the results appear in the tracker.

## What is shared and what is private

| Folder | What it holds | Shared |
|---|---|---|
| `course/` | The plan, lessons, exercises | Yes |
| `core/`, `server/`, `ui/` | The tracker app (`npm start`, http://localhost:4310) | Yes |
| `my/` | Your progress, answers, write-ups and code | No, excluded from Git |

If you received this course from someone else, you start with an empty `my/` folder. The tracker creates it on first run and you begin at session 1. In your first session the mentor asks about your background and goals and saves them in `my/profile.md`, so the teaching fits you.

## Without a mentor

You can still read the lessons, do the exercises and log sessions yourself: the Today screen has a "Log this session yourself" form. Lessons are written one session ahead, so only the lessons already in the course are available this way.

## Read lessons in the tracker, not in the folder

The files in `course/lessons/` contain every answer, rubric and hint, because the tracker checks your answers on your own computer. The tracker never sends them to the page. Opening the files yourself spoils the exercises.

## What you need

- Node 24 or newer. There is nothing to install: `npm start` runs the tracker as it is.
- A macOS or Linux shell with `curl` (on Windows, use WSL).
- Claude Code with your own Claude subscription, for the mentor and for assessed answers.

## Following along from a copy

New lessons are published in this repository by the course owner. Get them with `git pull`. If you reach a session whose lesson does not exist yet, your own mentor writes one locally in `course/`; before your next `git pull`, set those local changes aside with `git stash`, or the two versions will conflict.

The mentor's own instructions are in [course/MENTOR.md](course/MENTOR.md).
