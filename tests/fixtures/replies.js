// Plausible replies for every kind of request the app makes, chosen by the shape it asks for.
const ex = (type, extra) => ({ type, title: `T ${type}`, prompt: "Do it", topic: "topic", hints: ["h1", "SECRET-hint"], explanation: "SECRET-why", ...extra });
const phase = (name, category) => ({ name, category, sessions: 3, why: "w", understand: ["u"], build: ["b"], break: ["k"], checkpoint: "c" });
export const plan = (title = "Spanish for the ward") => ({
  title, subject: "Spanish", audience: "health workers", examplesFrom: "hospital work", technical: false, sessionHours: 1, sessionsPerWeek: 4,
  kinds: { understand: { name: "Learn", short: "Learn", what: "w" }, build: { name: "Practise", short: "Practise", what: "w" }, break: { name: "Use it", short: "Use", what: "w" } },
  categories: ["Basics", "Ward"], phases: [phase("Hello", "Basics"), phase("Pain", "Ward"), phase("Family", "Ward")],
  milestones: [{ afterPhase: 2, text: "first talk" }], rules: [], portfolioNote: "Nothing yet.",
});
const issue = (n) => ({ severity: "must", where: "phase 1", problem: `ISSUE-${n}`, fix: "fix" });
export function reply(schema, prompt, system) {
  const p = schema.properties, has = (...k) => k.every((x) => x in p);
  if (has("questions")) return { questions: prompt.includes("NOASK") ? [] : [{ question: "What level?", why: "start", options: ["None", "A little", "Good"], several: false }] };
  if (has("findings")) return { summary: "s", findings: ["a", "b", "c"], sources: [{ title: "Real", url: "https://example.org/a" }, { title: "Bad", url: "javascript:alert(1)" }] };
  // The planner's answers repeat what the learner wrote, as a careless model might, so a test can see they never reach a web step.
  if (has("plan", "responses")) {
    const said = (label) => prompt.match(new RegExp(`${label}: (.*)`))?.[1] ?? "";
    return { plan: plan("Spanish revised"), responses: [{ issue: 1, changed: true, answer: `done, since ${said("About the learner")}` }, { issue: 2, changed: false, answer: `kept, because ${said("Why")}` }] };
  }
  if (has("plan", "answer")) return { plan: plan("Spanish as wished"), answer: "changed" };
  if (has("phases")) return plan();
  if (has("verdict", "issues")) return { verdict: "fine", issues: system.includes("second review") ? [] : [issue(1)], earlier: [], sources: [] };
  if (has("style")) return { style: "manuscript", ownHue: false, hue: 0, texture: ["hola", "gracias"], find: "word", finds: "words", ranks: ["a", "b", "c", "d"] };
  if (has("sections")) {
    const work = prompt.includes("Write session 2") || p.kind.enum.length === 1;
    return work ? { kind: p.kind.enum.length === 1 ? "break" : "build", title: "Make it", tasks: ["t1", "t2"], sections: [{ heading: "Task", body: "Do this", exercises: [] }], criteria: ["SECRET-c1", "SECRET-c2", "SECRET-c3"], hints: p.kind.enum.length === 1 ? [] : ["first hint", "SECRET-second"] }
      : { kind: "understand", title: "Greetings", tasks: ["t1", "t2"], criteria: [], hints: [], sections: [{ heading: "One", body: "Text", exercises: [ex("choice", { options: ["a", "b"], choiceAnswer: [1] }), ex("number", { numberAnswer: 5 }), ex("order", { orderItems: ["1", "2", "3"] }), ex("explain", { rubric: ["SECRET-rubric"] })] }] };
  }
  if (has("issues", "reading")) return { issues: [], reading: { title: "Page", url: "https://example.org/read", why: "Look" } };
  if (has("points")) return { points: [1, 2, 3, 4, 5, 6].map((number) => ({ number, met: true, note: "ok" })) };
  // The mentor chat: says which hidden keys reached it, so a test can see none did; suggests a gap when asked to.
  if (has("reply", "gap") && prompt.includes("LEAK-BUG")) return { reply: "Look closely at line 2.", gap: "" };
  if (has("reply", "gap")) return { reply: `Seen: ${(prompt.match(/SECRET-[a-z]+/g) ?? []).join(",") || "none"}; lesson: ${prompt.includes("The lesson on screen") ? "yes" : "no"}`, gap: prompt.includes("GAP-PLEASE") ? "Hash lengths" : "", action: /ACT-(LOG|NEXT|WRITE)/.test(prompt.split("The learner now writes:").pop()) ? { LOG: "log_lesson", NEXT: "open_next", WRITE: "write_next" }[prompt.split("The learner now writes:").pop().match(/ACT-(LOG|NEXT|WRITE)/)[1]] : "", ...(prompt.includes("ASK-EARLIER") ? { reply: `earlier: ${prompt.split("The learner now writes:")[0].includes("MARK-ONE") ? "yes" : "no"}` } : {}) };
  // A boss of five steps in a row; step n's answer is n * 10. A miss moves on; a miss on the last step lets it escape.
  if (has("boss", "intro", "steps")) return { boss: "The Fixture Worm", intro: "It spreads.", victory: "Contained.", defeat: "It got out.",
    steps: [1, 2, 3, 4, 5].map((n) => ({ story: `Step ${n}.`, hitText: "Hit.", missText: "Miss.", onHit: n === 5 ? 0 : n + 1, onMiss: n === 5 ? 0 : n + 1,
      exercise: { type: "number", title: `Q${n}`, prompt: `BOSS-${n}`, numberAnswer: n * 10, unit: "", explanation: `BOSS-KEY-${n}` } })) };
  if (has("verdict", "reason")) return prompt.includes("CLAIM-RIGHT")
    ? { verdict: "learner_right", reason: "You are right.", fixed: { type: "number", title: "T number fixed", prompt: "Do it again", hints: ["h1", "h2"], explanation: "SECRET-fixed", numberAnswer: 50, unit: "" } }
    : { verdict: "key_stands", reason: "The key is right." };
  if (has("criteria")) return { criteria: [1, 2, 3].map((number) => ({ number, met: number < 3 || !prompt.includes("WEAK"), note: "n" })), summary: "s", strengths: ["x"], gaps: prompt.includes("WEAK") ? ["verbs"] : [] };
  const wrong = prompt.includes("WRONG");
  return { verdict: wrong ? "incorrect" : "correct", feedback: "f", reteach: "r", followUp: "follow?", gapTopic: "gap topic", covered: wrong ? [] : [0, 1] };
}
