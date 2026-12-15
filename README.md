# Course Studio

A calm, game-like place to learn cybersecurity: you learn by doing, you find things out as you go, and you want to come back tomorrow.

![The Progress page: rank, streak, pace, forecast and the next session, with Hex in the corner](docs/screenshot-progress.png)

It runs on your own computer. You read a lesson, answer its exercises where they appear, collect hidden flags, climb through ranks, keep a weekly streak alive and face a boss at the end of a phase. Hex, a small hooded robot, keeps you company and answers your questions. The course that ships with it takes a web developer to job-ready security work in 244 sessions.

Under the game, Course Studio is an engine. It can plan, write and teach a course on **any** subject, so you can use it as a template for whatever you want to learn next.

One honest note: I made the interface for my own pleasure. The look, the animations, the robot and the wording are my taste, and they are opinionated. If yours is different, fork it and restyle it. Every color, font and background lives in a handful of files (see [CONTRIBUTING.md](CONTRIBUTING.md#add-or-change-a-style)).

![A lesson: what you will be able to do, a private notes box, and the first section](docs/screenshot-lesson.png)

## What you get

- **A full cybersecurity course.** 244 sessions of about 2.5 hours in 14 phases, from orientation and Linux through web security, cryptography, binary exploitation, offensive and defensive work, cloud and the supply chain, to a capstone and the job hunt. The plan is in [ROADMAP.md](ROADMAP.md). The lessons of phase 0 ship written; later lessons are written one at a time as you reach them, so each one can build on what you found hard.
- **Lessons you work through.** Exercises sit right after the material they test: written answers, predictions you lock in before seeing the result, calculations, sorting into categories, putting steps in order, finding the flawed line of code, pasting terminal output, and lab flags. You say how sure you are before you send.
- **A memory that brings things back.** Anything you miss becomes a knowledge gap that returns as a review card after 3, 7, 21 and 60 days, until you get it right four times in a row. A short daily warm-up asks earlier exercises again.
- **The game layer.** Ranks that rise with every finished phase (from Guest to Root), a weekly streak, hidden flags tucked into the pages, bonus labs that 20 flags unlock (short missions built from your own gaps, each ending in a true story from security history), a collection book of those stories, and boss fights over a finished phase, with three lives and a branching path.
- **Hex, the mentor.** A chat beside every page that knows the course, where you are and the lesson on screen, but never the answer to an exercise you have not finished. You can also study with a mentor in [Claude Code](https://claude.com/claude-code), which follows [course/MENTOR.md](course/MENTOR.md).
- **AI that is checked.** New lessons are written by one AI agent and checked by a second one for facts and answer keys before you see them. Every reply is checked against a strict shape before it is saved or shown. If you think an answer key is wrong, you can say so; a checker reads your objection and corrects the exercise when you are right.
- **Five designed styles.** Terminal (the security course), Manuscript, Studio, Lab and Workshop, each with its own moving background, light and dark, and a reduced-motion setting.

## Quick start

You need Node 24 or newer and a macOS or Linux shell (on Windows, use WSL). There is nothing to install.

```bash
git clone https://github.com/cociugsergiu/cybersecurity-course.git
cd cybersecurity-course
npm start
```

Then open http://localhost:4310. The server listens on 127.0.0.1 only.

### Connect an AI

The lessons that exist, the instant-check exercises, the warm-up, review cards, flags, ranks, streaks and boss fights you have already built work without any AI. Writing new lessons, grading written answers, the chat, bonus labs, boss fights and the planner need one. There are two ways:

| Engine | For | Cost |
|---|---|---|
| The Anthropic API with your own key | Everyone | Anthropic bills you for what you use |
| The `claude` command | People who already use [Claude Code](https://claude.com/claude-code) | Counts toward that account |

For the API, start the app with the key in the environment:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm start
```

The key stays in the server's memory: it is never written to a file, and it is removed from the environment so no program the app starts inherits it. For the `claude` command, install it and sign in; the app finds it on your `PATH` or in the usual install folders. With both available, the app uses the API first. **Settings** lets you pick one.

**Costs.** A new install has a spending limit of **$20 a month**, counted at API prices. Every page warns at 80%; at 100% new AI requests stop until next month, unless you raise the limit or allow AI for the rest of the day in Settings (0 means no limit). With the `claude` command the count is an estimate of what the same work would cost through the API; your plan counts its own way. Settings shows what was used so far and this month's share of the limit. With an API key, each web search during planning and lesson checks costs about $0.01 on top.

### What uses the AI, and what does not

| Feature | AI | Notes |
|---|---|---|
| Planner, lessons, written-answer grading, work review | Yes | Planning, lessons and reviews use the strong model; light steps (grading, intake, research, chat) the fast one. "Save on light work" in Settings controls this. |
| Writing the next lesson ahead | Yes, one lesson | Off until you switch it on in Settings. Then only one lesson ahead, and only if you logged a session in the last 7 days. |
| "Something wrong with this exercise?" | One request | After at least two attempts, twice per exercise at most. |
| Mentor chat | One request per message | The last 20 messages go along. |
| Bonus labs and boss fights | One request to build | Playing and replaying cost nothing. |
| Saved test conversations (`npm run eval`) | Yes | Shows an estimate and asks first. Never part of `npm test`. |
| Warm-up, review cards, collection, backups, ranks, streaks | No | Free. |
| Speaking instead of typing | No AI, but | The browser does it: Chrome and Edge send the audio to Google or Microsoft, Safari to Apple. The app asks once before the first use. |

### Environment variables

| Variable | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | Your Anthropic API key. Kept in memory only. |
| `COURSE_CLAUDE_BIN` | Full path to the `claude` command, if it is installed somewhere unusual. |
| `COURSE_ASSESSOR_MODEL` | The model the `claude` command uses for its strong work, instead of the one chosen in Settings. |
| `PORT` | The port to listen on (default 4310). The address is always 127.0.0.1. |
| `COURSE_PACK_DIR` | The course folder to use instead of `course/`. |
| `COURSE_DATA_DIR` | The folder for your own data instead of `my/`. |
| `COURSE_API_URL` | For the tests only: a recorded stand-in for the Anthropic API. Only an address on 127.0.0.1 is accepted, so a key cannot be sent elsewhere. |

## How a session works

1. Open **Progress**. It shows your next session, its checklist, and any review cards due. Clear those first.
2. If the lesson is not written yet, press **Write this session**. A writer drafts it, a second agent checks its facts and answer keys, and the writer fixes what the check found. Or open this folder in Claude Code and say **"start the next session"**.
3. Read the lesson and answer its exercises. A missed written answer gets a new explanation and a follow-up question; after three misses the solution is shown. Instant-check exercises show the solution after two misses. Pasted output and lab flags are never shown: you keep trying.
4. An Understand session logs itself when every exercise is finished, and asks how long it really took. Build, Break and checkpoint sessions end when you hand in your work at the bottom of the page and it is accepted (or when the mentor in Claude Code reviews and closes it).

| Kind of session | What you do |
|---|---|
| **Understand** | Read the lesson, answer its exercises, read one primary source, explain the topic back |
| **Build** | Build to a specification yourself; hints come in small steps; the work is reviewed |
| **Break and review** | Attack a lab target, write up the flaw and the fix, take a closing quiz |

Progress is counted in sessions, not dates. Log the hours a session really took: a long day can cover several, a short evening part of one, and the Roadmap forecasts your finish from your real pace. The same guide is in the app under **How it works**.

Read lessons in the app, not in the folder. The files in `course/lessons/` hold every answer, rubric and hint, because answers are checked on your computer; the app never sends them to the page.

## Use it for any subject

Open **Courses**, then **Create a course**. Write a few sentences about yourself, your goal, your reason and your weekly hours; you may get up to four questions back. Then the planner:

1. researches the field as it is today, on the web,
2. writes a first plan,
3. has two separate reviewers check it, and improves it,
4. has two new reviewers check the result, and finishes it,
5. chooses a look that fits the subject: one of the five styles, the names of its ranks and finds, and a color if one belongs to the subject.

Before it starts you see an estimate of what it will cost. Every finished step is saved, so you can close the app and continue later. You read the plan, what the reviews changed and the sources, then accept it or say what you want different. From then on the course works like the security one: lessons are written one session at a time, and the game layer adapts (flags become letters, gold leaves, specimens or tokens; ranks and session kinds get names that fit).

**Course packs.** A course is a folder: `course.json` (the plan, phases, ranks, look) and its lesson files in Markdown. The security course in `course/` is one; courses you create live in `my/courses/`. You can write a pack by hand too: [CONTRIBUTING.md](CONTRIBUTING.md#write-or-change-a-course-pack) describes the format.

**Sharing and importing.** On the Courses page, any course can be saved as one file in two ways: a **course** file (the plan and shared lessons, nothing personal: what you give a friend) or a **backup** (everything, including your progress, answers, handed-in work and chat). Importing always makes a new course and never writes over one you have. A course file from someone else is untrusted: every path and size in it is checked before anything is written, its lessons are checked when they load, and everything it says reaches the AI only as data inside a fence, never as instructions. It is still text written by a stranger that the AI reads, so treat such files with care.

## Privacy

Everything stays on your computer.

| Folder | What it holds | Shared |
|---|---|---|
| `course/` | The security course: plan, lessons, exercises, the mentor guide | Yes |
| `core/`, `server/`, `ui/` | The app | Yes |
| `my/` | Your progress, answers, notes, chat, work, settings, spending count, and the courses you create | No, excluded from Git |

If you got this from someone else, you start with an empty `my/` folder and begin at session 1; the first thing you save creates it.

**What goes to the AI** (only when a feature that needs it runs): the course plan and the lesson text involved, your answer and the rubric it is judged against, your recent chat messages, the work you hand in, your open gaps, and what you wrote about yourself in the planner or in `my/profile.md`. The AI gets no tools to read or write your files or run commands. With the `claude` command it may search the web, but it never fetches pages. Nothing else leaves your computer, apart from speech in the browser described above.

## How it works

```
 browser (ui/)                    server/                       core/
 ─────────────                    ───────                       ─────
 views, components,  ── /api/ ──▶ http.ts   guard: 127.0.0.1,   app.ts ─▶ domain/   courses, exercises, progress
 effects, styles     ◀── JSON ─── routes.ts Host, Origin, JSON         ─▶ storage/  JSON files in course/ and my/
 TypeScript, types   ◀── files ── static.ts strips TS types            ─▶ ai/       Anthropic API or claude command
 stripped on the way                                                   ─▶ lessons/, planner/, mentor/
```

No framework, no packages and no build step: Node runs the TypeScript directly, and the server strips the types from the page's scripts as it sends them. Every answer is checked on the server, and the page only ever sees exercises without their answers. The full map, and how to add a page, an action, an exercise type or a style, is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Feedback

Found a bug, a wrong answer key, an unclear lesson or a broken lab? Please [open an issue](https://github.com/cociugsergiu/cybersecurity-course/issues/new/choose). For a lesson, include the session id (such as `p3-s12`): it is the end of the lesson page's address. Ideas and questions are welcome in the repository's Discussions too.

## Security

The app is local-only by design: it listens on 127.0.0.1, accepts only its own page, sends a strict Content-Security-Policy, and treats shared course files and everything the AI returns as untrusted. To report a vulnerability, please do it privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

The course teaches attacks. Practise them only on your own lab, on platforms built for it, or on targets that gave you written permission.

## License

The code is released under the [MIT License](LICENSE). The course content in `course/` and [ROADMAP.md](ROADMAP.md) is released under [CC BY-SA 4.0](course/LICENSE.md): share and adapt it freely, with credit, under the same license.
