// What every AI engine can do. The rest of the app only knows this file, never which engine is behind it.
import type { Json } from "../types.ts";

export type Purpose = "assess" | "bonus" | "intake" | "research" | "plan" | "review" | "lesson" | "check" | "look" | "work" | "chat" | "dispute" | "boss" | "judge";

export type Ask = {
  purpose: Purpose;
  /** Fixed instructions, written by this app. */
  system: string;
  /** The request. Text from the learner or the web goes in here, wrapped with fence(). */
  prompt: string;
  /** JSON schema of the reply. */
  schema: Json;
  /** Let this request search the web. It can do nothing else: no files, no commands. */
  web?: boolean;
  /** Says what is wrong with a reply that has the right form, or null. The model gets to hear it and tries once more. */
  check?: (data: any) => string | null;
  signal?: AbortSignal;
};

export type Usage = { input: number; output: number; searches: number; cost: number };
export type Reply = {
  data: any;
  usage: Usage;
  /** Pages the engine really saw while searching, when it can tell. */
  seen: string[];
};

export type Engine = {
  id: "api" | "claude";
  /** null when it can be used, otherwise the reason it cannot. */
  problem(): Promise<string | null>;
  ask(a: Ask): Promise<Reply>;
};

export type AiStatus = { ready: boolean; engine: Engine["id"] | null; reason: string };
export type Ai = { ask(a: Ask): Promise<Reply>; status(): Promise<AiStatus> };

/** A failure worth explaining. kind lets the app tell "fix your key" from "try again". */
export class AiError extends Error {
  kind: "setup" | "busy" | "network" | "reply" | "declined" | "stopped" | "budget";
  /** What the failed request still used, and is billed for: a cut-off, refused or unreadable reply costs as much as a good one. */
  usage?: Usage;
  constructor(kind: AiError["kind"], message: string, usage?: Usage) { super(message); this.kind = kind; if (usage) this.usage = usage; }
}

/** Whether a request used anything worth counting. */
export const used = (u: Usage | undefined): u is Usage => Boolean(u && (u.input || u.output || u.searches || u.cost));
export const noUsage = (): Usage => ({ input: 0, output: 0, searches: 0, cost: 0 });
/** Which model a request goes to: the strong one, or the fast one for light work (see config.ai.tier). */
export type ModelFor = (purpose: Purpose) => string;
export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output, searches: a.searches + b.searches, cost: a.cost + b.cost });
