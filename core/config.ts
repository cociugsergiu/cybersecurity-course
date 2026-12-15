// Every setting and limit of the app, in one place. Nothing here is about a particular subject or learner.

export const APP_NAME = "Course Studio"; // placeholder name; change it here

export const config = {
  port: 4310,
  /** A request body may not be larger than this. */
  maxBodyBytes: 128 * 1024,

  course: {
    sessionHours: 2.5,
    plannedPace: 3, // sessions a week
  },
  review: {
    /** A gap comes back after these many days; a correct answer at every step closes it. */
    steps: [3, 7, 21, 60],
    /** After this many assessed misses the solution is shown, so nobody is stuck arguing with a grader. */
    maxWrittenMisses: 3,
  },
  planner: {
    /** Follow-up questions asked before planning, at most. */
    maxQuestions: 4,
    /** Characters. The form shows these, and the server holds to them. */
    text: { goalMin: 3, goal: 300, background: 1500, answer: 200, request: 1000 },
    maxPhases: 16,
    maxSessions: 400,
    /** For the estimate before a plan starts: how often each kind of request runs in one plan, and what a typical one
        reads and writes. Once this computer has made plans, their real average replaces these. */
    estimate: {
      calls: { intake: 1, research: 1, plan: 3, review: 4, look: 1 },
      tokens: { intake: [8_000, 2_000], research: [60_000, 12_000], plan: [30_000, 25_000], review: [40_000, 8_000], look: [6_000, 1_500] },
      searches: { research: 10, review: 4 },
      /** How much smaller a plan is for each answer to "How far do you want to get?", in the order the form lists them. */
      size: [0.35, 0.6, 0.85, 1],
    },
  },
  bonus: {
    findsPerLab: 20,
  },
  /** The mentor chat beside every page. History is kept per course in chat.json. */
  chat: {
    enabled: true,
    /** Messages kept on disk, and the most recent ones sent along with a new question. */
    keep: 200, send: 20,
    maxChars: 4000,
    /** How much of the open lesson's text goes along as context. */
    lessonChars: 14_000,
  },
  /** Boss fights: a branching scenario over a finished phase, faced before or after its checkpoint. */
  boss: {
    enabled: true,
    lives: 3,
    /** Steps the writer is asked for; a run needs only the hits along one path. */
    minSteps: 5, maxSteps: 8,
    /** Share of the phase's sessions done before the boss can be faced. */
    unlockShare: 0.6,
    /** When true, a phase's checkpoint counts as passed only once its boss is beaten too. */
    requiredForCheckpoint: false,
  },
  /** Writing the next lesson in advance. */
  writeAhead: {
    /** Only for a learner who logged a session in this many days, so a paused course costs nothing. */
    activeDays: 7,
  },
  /** The monthly AI budget set in Settings, counted at API prices (an estimate with the claude command). */
  budget: {
    /** Share of the budget at which every page shows a warning. */
    warnAt: 0.8,
  },
  /** The daily warm-up on Today: earlier auto-checked exercises asked again. No AI, so it costs nothing. */
  warmup: {
    enabled: true,
    size: 5,
    /** Written exercises added on top, checked by the learner against the model points: no AI, so no cost. */
    written: 1,
    /** Missed days forgiven in each calendar week before the warm-up streak breaks. */
    graceDaysPerWeek: 1,
    /** An exercise comes back in a warm-up no sooner than this many days after the last time. */
    restDays: 3,
  },
  /** The skill map: how solid each topic is, from the learner's own answers. Weights are fractions of full strength. */
  skills: {
    /** Off for now: the page does not look right yet. Exercises keep their topic tags, so it can come back. */
    enabled: false,
    /** What one exercise says about its topic. */
    firstTry: 1, laterRight: 0.65, shown: 0.25, stillOpen: 0.3,
    /** An open gap on the topic takes this off; each correct review in a row adds the next. */
    openGap: 0.25, reviewStreak: 0.05,
    /** Knowledge fades: after this many days without a right answer, strength drops a little, down to fadeFloor. */
    fadeAfterDays: 30, fadeOverDays: 180, fadeFloor: 0.6,
  },
  /** The collection book: the fun facts of finished bonus labs. */
  collection: { enabled: true },
  /** Backups and shared courses: one JSON file per course (core/storage/transfer.ts). */
  transfer: {
    enabled: true,
    maxBytes: 20 * 1024 * 1024,
    maxFileBytes: 2 * 1024 * 1024,
    maxFiles: 3000,
  },
  /** "This is wrong" on an exercise: a checker reads the objection and corrects the exercise when the learner is right. */
  disputes: {
    enabled: true,
    /** The learner must have answered at least this often first, so disputing is never quicker than trying. */
    afterAttempts: 2,
    perExercise: 2,
    maxChars: 1500,
  },
  ai: {
    /** The strong model: planning, reviews, lessons, checking. Used with an API key unless Settings names another one.
        With the claude command, empty means its own default. */
    model: "claude-opus-5-5",
    /** The fast, cheaper model for light steps, unless Settings turns economy off. */
    fastModel: "claude-sonnet-5-5",
    /** Which model each kind of request uses. A new kind of request is added here, in timeout and in effort. */
    tier: { assess: "fast", bonus: "fast", intake: "fast", research: "fast", plan: "strong", review: "strong", lesson: "strong", check: "strong", look: "fast", work: "strong", chat: "fast", dispute: "strong", boss: "strong", judge: "strong" },
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"],
    /** Dollars per million tokens, for the estimates. Cached input is cheaper: written at cacheWrite, read at cacheRead times the price. */
    cacheWrite: 1.25, cacheRead: 0.1,
    price: {
      "claude-opus-5-5": { input: 4, output: 20 },
      "claude-sonnet-5-5": { input: 2, output: 10 },
      "claude-fable-5-2": { input: 8, output: 40 },
    },
    pricePerSearch: 0.01,
    maxTokens: 64_000,
    /** Seconds each kind of request may take. */
    timeout: { assess: 120, bonus: 300, intake: 180, research: 900, plan: 1200, review: 900, lesson: 1200, check: 900, look: 300, work: 300, chat: 180, dispute: 300, boss: 600, judge: 300 },
    /** How hard the model thinks about each kind of request. */
    effort: { assess: "medium", bonus: "medium", intake: "low", research: "medium", plan: "high", review: "high", lesson: "high", check: "high", look: "low", work: "medium", chat: "low", dispute: "high", boss: "medium", judge: "medium" },
    /** How many web searches one research or review step may run. */
    maxSearches: 12,
    /** A reply in the wrong form is asked for again, up to this many tries in total. */
    attempts: 3,
  },
} as const;
