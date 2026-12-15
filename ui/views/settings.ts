// Settings: which AI does the writing and judging, what it has used so far, and the monthly spending limit.
import { state } from "../app/state.js";
import { desc, esc, pill } from "../components/html.js";
import { accessibilityCard } from "../components/accessibility.js";
import { hexMotionCard } from "../components/hex-motion.js";
import { motionCard } from "../components/motion.js";
import { pageHead } from "../components/page-head.js";
import { hoursLogged, isDone, slots } from "../app/state.js";
import { friendlyDate } from "./dates.js";

export function viewSettings(): string {
  const { settings, ai, usage, models, fastModel } = state.app;
  const engine = (value: string, title: string, text: string) => `<label class="engine"><input type="radio" name="engine" value="${value}" ${settings.engine === value ? "checked" : ""}><span><b>${title}</b><br><span class="muted">${text}</span></span></label>`;
  const key = ai.hasKey ? "Your key is set. It is never shown here or written to a file by this app."
    : "Start the app with your key in its environment: <code>ANTHROPIC_API_KEY=… npm start</code>. It is never written to a file by this app.";
  const num = (n: number) => Math.round(n).toLocaleString("en-US");
  return `${pageHead([["settings"]], "Settings", desc("The AI that plans your courses, writes your lessons and reads your answers."))}
  <form class="card" data-form="settings"><div class="row"><h2>AI</h2>${ai.ready ? pill("done", ai.engine === "api" ? "Connected: API key" : "Connected: claude command") : pill("warn", "Not connected")}</div>
    ${ai.ready ? "" : `<p>Not connected: ${esc(ai.reason)}.</p>`}
    <fieldset class="plain engines"><legend>Which AI to use</legend>
    ${engine("auto", "Choose for me", "Your API key if there is one, otherwise the claude command.")}
    ${engine("api", "Anthropic API with my own key", `You pay Anthropic for what you use. ${key}`)}
    ${engine("claude", "The claude command on this computer", "For people who already use Claude Code in a terminal and are signed in there. Its usage counts toward that account.")}
    </fieldset>
    <label class="check"><input type="checkbox" name="claudeCommand" ${settings.claudeCommand ? "checked" : ""}> <span>Allow this app to use the claude command</span></label>
    <label class="check"><input type="checkbox" name="economy" ${settings.economy ? "checked" : ""}> <span>Save on light work: questions, research, grading and chat use ${esc(fastModel)}, a faster and cheaper model. Plans, reviews and lessons always use the model below.</span></label>
    <label class="check"><input type="checkbox" name="prepareAhead" ${settings.prepareAhead ? "checked" : ""}> <span>Write the next lesson in advance, while you study, so it is ready when you are. One lesson ahead at most, and it uses AI credit before you ask. Off unless you switch it on.</span></label>
    <label class="field">Model<select name="model" class="auto"><option value="">Standard</option>${models.map((m: string) => `<option ${m === settings.model ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
    <div class="row"><button type="submit">Save</button><span class="error" role="alert"></span></div></form>
  ${budgetCard()}
  ${accessibilityCard()}
  ${motionCard()}
  ${state.app.features?.chat === false ? "" : hexMotionCard()}
  ${historyCard()}
  <div class="card"><h2>Used so far</h2>
    <p>${num(usage.input)} tokens read, ${num(usage.output)} written, ${num(usage.searches)} web searches. Estimated at API prices: <b>$${Number(usage.cost).toFixed(2)}</b></p>
    <p class="muted">An estimate for all courses together. Your Anthropic account shows the real amount.</p></div>`;
}

/** The monthly limit. AI requests stop once it is reached, until it is raised or allowed for the rest of the day. */
function budgetCard(): string {
  const b = state.app.budget ?? { limit: 0, spent: 0, share: 0, over: false, allowedToday: false };
  const status = !b.limit ? "No limit set." : b.over ? pill("warn", "Used up: AI requests are paused") : b.allowedToday ? pill("warn", "Over the limit, allowed for today") : `${Math.round(b.share * 100)}% used.`;
  return `<form class="card" data-form="budget"><h2>Spending limit</h2>
    <p>This month: <b>$${Number(b.spent).toFixed(2)}</b>${b.limit ? ` of $${Number(b.limit).toFixed(2)}` : ""}. ${status}</p>
    <label class="field">Monthly budget in dollars, at API prices<input type="number" name="monthlyBudget" min="0" step="1" value="${esc(b.limit)}" class="short" aria-describedby="budget-help"></label>
    <p class="muted" id="budget-help">The app starts with a small limit, so nothing runs up a surprise; set 0 for no limit. Counted from what each request reports. With the claude command it is an estimate of what the same work would cost through the API; your plan counts its own way. Every page warns at 80%. At 100%, new AI requests stop; nothing you have is lost.</p>
    <div class="row"><button type="submit">Save limit</button>${b.over ? `<button type="button" class="quiet" data-allow-today>Allow AI for the rest of today</button>` : ""}<span class="error" role="alert"></span></div></form>`;
}

/** History lives here, out of the menu: a short summary with a link to the full log. Only while a course is open. */
function historyCard(): string {
  if (!state.course) return "";
  const done = slots.filter((s) => isDone(s.id)).length;
  return `<div class="card"><h2>History</h2>
    <p>${done} session${done === 1 ? "" : "s"} logged, ${hoursLogged()} hours, since ${esc(friendlyDate(state.progress.startDate, state.today))}.</p>
    <p class="muted">Every session with its date, hours, quiz score and notes. A session logged by mistake can be removed from the log there.</p>
    <p><a class="phlink" href="#history"><span>Open the history</span></a></p></div>`;
}
