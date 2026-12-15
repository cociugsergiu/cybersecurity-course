// Picks the engine, checks every reply against its schema, and keeps count of what was used.
import { config } from "../config.ts";
import type { Json } from "../types.ts";
import { anthropicApi } from "./anthropic-api.ts";
import { claudeCommand } from "./claude-command.ts";
import { AiError, type Ai, type AiStatus, type Engine, type Purpose, type Usage } from "./engine.ts";
import { mismatch } from "./schema.ts";

export type AiSettings = { engine: "auto" | "api" | "claude"; model: string; claudeCommand: boolean; economy: boolean };

export function createAi(options: {
  key: () => string | null;
  settings: () => Promise<AiSettings>;
  onUsage?: (purpose: string, usage: Usage) => Promise<void>;
  /** Says why no new request may start (a spending limit), or null. */
  allowed?: () => Promise<string | null>;
}): Ai {
  let current: AiSettings = { engine: "auto", model: "", claudeCommand: false, economy: true };
  /** Light work goes to the fast model, unless economy is off. strong is what the engine uses otherwise. */
  const pick = (strong: string) => (p: Purpose) => current.economy && config.ai.tier[p] === "fast" ? config.ai.fastModel : strong;
  const api = anthropicApi(options.key, (p) => pick(current.model || config.ai.model)(p));
  const claude = claudeCommand((p) => pick(process.env.COURSE_ASSESSOR_MODEL || current.model)(p));

  async function choose(): Promise<{ engine: Engine | null; reason: string }> {
    current = await options.settings();
    const order = current.engine === "api" ? [api] : current.engine === "claude" ? [claude] : [api, claude];
    const reasons: string[] = [];
    for (const e of order) {
      const problem = e === claude && !current.claudeCommand ? "the claude command is turned off in Settings" : await e.problem();
      if (!problem) return { engine: e, reason: "" };
      reasons.push(problem);
    }
    return { engine: null, reason: reasons.join(", and ") };
  }

  return {
    async status(): Promise<AiStatus> {
      const { engine, reason } = await choose();
      return { ready: Boolean(engine), engine: engine?.id ?? null, reason };
    },
    async ask(a) {
      const { engine, reason } = await choose();
      if (!engine) throw new AiError("setup", reason);
      const stop = await options.allowed?.();
      if (stop) throw new AiError("budget", stop);
      let complaint = "", previous = "";
      for (let attempt = 1; ; attempt++) {
        const reply = await engine.ask(complaint ? { ...a, prompt: `${a.prompt}\n\nYour previous reply:\n${previous}\n\nIt was rejected: ${complaint}. Correct that, look for other places with the same mistake, and reply again in full.` } : a);
        await options.onUsage?.(a.purpose, reply.usage).catch(() => {}); // counting must never lose an answer
        const wrong = mismatch(a.schema as Json, reply.data) ?? a.check?.(reply.data) ?? null;
        if (!wrong) return reply;
        complaint = wrong;
        previous = JSON.stringify(reply.data);
        if (attempt >= config.ai.attempts) throw new AiError("reply", `the reply was not usable (${wrong}); try again`);
      }
    },
  };
}
