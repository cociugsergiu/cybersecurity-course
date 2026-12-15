// What a request is likely to cost, at API prices, before it runs. With the claude command nobody is billed per request;
// the same figure then says how much of a subscription's allowance it uses, roughly.
import { config } from "../config.ts";
import type { Purpose, Usage } from "./engine.ts";

type Seen = Record<string, Usage & { calls?: number }>;

/** Dollars for one request of this kind: the real average on this computer when there is one, otherwise the profile in config. */
export function perCall(purpose: Purpose, seen: Seen, models: { strong: string; fast: string; economy: boolean }): number {
  const had = seen[purpose];
  if (had?.calls && had.cost > 0) return had.cost / had.calls;
  const [input, output] = (config.planner.estimate.tokens as Record<string, readonly number[]>)[purpose] ?? [10_000, 3_000];
  const model = models.economy && config.ai.tier[purpose] === "fast" ? models.fast : models.strong;
  const p = config.ai.price[model as keyof typeof config.ai.price] ?? config.ai.price[config.ai.model];
  const searches = (config.planner.estimate.searches as Record<string, number>)[purpose] ?? 0;
  return (input * p.input + output * p.output) / 1e6 + searches * config.ai.pricePerSearch;
}

/** A plan, for each answer to "How far do you want to get?", in dollars, rounded to make clear it is a guess. */
export function planEstimates(seen: Seen, models: { strong: string; fast: string; economy: boolean }): number[] {
  const one = Object.entries(config.planner.estimate.calls).reduce((sum, [p, n]) => sum + n * perCall(p as Purpose, seen, models), 0);
  return config.planner.estimate.size.map((f) => Math.max(0.5, Math.round(one * f * 2) / 2));
}
