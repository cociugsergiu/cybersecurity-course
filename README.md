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

**During**

1. Read the lesson in the tracker and tick tasks off as you go.
2. Ask questions, take quizzes and explain topics back in the chat.
3. Save your code and write-ups under `my/work/`. The mentor reviews them there.

**Ending**

1. Tell the mentor you are done and roughly how long it took.
2. The mentor records the session, your quiz score, knowledge gaps, grades and portfolio items.
3. The tracker shows what comes next.

| Kind of session | What you do |
|---|---|
| **Understand** | Warm-up quiz, read the lesson and one primary source, explain the topic back |
| **Build** | Build to a specification yourself; hints come in small steps; the mentor reviews it |
| **Break and review** | Attack a lab target, write up the flaw and the fix, take a closing quiz |

Progress is counted in sessions of about 2.5 hours, not dates. A long day is several sessions, a short evening is part of one, and the tracker forecasts your finish date from your real pace.

## What is shared and what is private

| Folder | What it holds | Shared |
|---|---|---|
| `course/` | The plan, lessons, exercises | Yes |
| `app/` | The tracker | Yes |
| `my/` | Your progress, answers, write-ups and code | No, excluded from Git |

If you received this course from someone else, you start with an empty `my/` folder. The tracker creates it on first run and you begin at session 1.

## Without a mentor

You can still read the lessons, do the exercises and log sessions yourself: the Today screen has a "Log this session yourself" form. Lessons are written one session ahead by the mentor, so only lessons that already exist in `course/lessons/` are available this way.

The mentor's own instructions are in [course/MENTOR.md](course/MENTOR.md).
