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
  },
  bonus: {
    findsPerLab: 20,
  },
  ai: {
    /** Used with an API key unless Settings names another model. The claude command uses its own default. */
    model: "claude-opus-5-5",
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"],
    /** Dollars per million tokens, for the estimate shown in Settings. */
    price: {
      "claude-opus-5-5": { input: 4, output: 20 },
      "claude-sonnet-5-5": { input: 2, output: 10 },
      "claude-fable-5-2": { input: 8, output: 40 },
    },
    pricePerSearch: 0.01,
    maxTokens: 64_000,
    /** Seconds each kind of request may take. */
    timeout: { assess: 120, bonus: 300, intake: 180, research: 900, plan: 1200, review: 900, lesson: 1200, check: 900, look: 300, work: 300 },
    /** How hard the model thinks about each kind of request. */
    effort: { assess: "medium", bonus: "medium", intake: "low", research: "medium", plan: "high", review: "high", lesson: "high", check: "high", look: "low", work: "medium" },
    /** How many web searches one research or review step may run. */
    maxSearches: 12,
    /** A reply in the wrong form is asked for again, up to this many tries in total. */
    attempts: 3,
  },
} as const;
