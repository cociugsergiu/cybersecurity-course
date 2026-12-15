// Engine 2: the Anthropic API with the person's own key. Plain HTTPS, because this app has no packages to install.
// The key lives in memory only. It goes to api.anthropic.com and nowhere else.
import { config } from "../config.ts";
import type { Json } from "../types.ts";
import { addUsage, AiError, noUsage, type Ask, type Engine, type ModelFor, type Usage } from "./engine.ts";
import { closed } from "./schema.ts";

/** Tests point this at a recorded server. Only an address on this computer is accepted, so a key cannot be sent elsewhere. */
function endpoint(): string {
  const test = process.env.COURSE_API_URL;
  if (test && new URL(test).hostname === "127.0.0.1") return test;
  return "https://api.anthropic.com";
}

const explain = (status: number, message: string): AiError => {
  if (status === 401) return new AiError("setup", "the API key was not accepted; check it in Settings");
  if (status === 403) return new AiError("setup", "this API key is not allowed to use the chosen model");
  if (status === 404) return new AiError("setup", "the chosen model was not found; check it in Settings");
  if (status === 429) return new AiError("busy", "the API limit was reached; wait a little and try again");
  if (status >= 500) return new AiError("busy", "the Anthropic API is busy right now; try again in a minute");
  return new AiError(/credit|billing/i.test(message) ? "setup" : "reply", message.slice(0, 200) || `the API refused the request (${status})`);
};

/** Dollars and tokens for what the API reported so far. */
function priced(usage: Json, model: string): Usage {
  const fresh = Number(usage.input_tokens) || 0, read = Number(usage.cache_read_input_tokens) || 0, written = Number(usage.cache_creation_input_tokens) || 0;
  const output = Number(usage.output_tokens) || 0, searches = Number(usage.server_tool_use?.web_search_requests) || 0;
  const p = config.ai.price[model as keyof typeof config.ai.price];
  const cost = p ? ((fresh + written * config.ai.cacheWrite + read * config.ai.cacheRead) * p.input + output * p.output) / 1e6 : 0;
  return { input: fresh + read + written, output, searches, cost: cost + searches * config.ai.pricePerSearch };
}

const unreadable = () => new AiError("reply", "the Anthropic API sent a reply that could not be read; try again");

/** One streamed request. Streaming keeps long answers from running into a connection timeout. What it used is reported
 *  through count, also when it fails half-way: the tokens are billed either way. */
async function request(key: string, body: Json, signal: AbortSignal, count: (u: Usage) => void): Promise<{ content: Json[]; stop: string }> {
  let res: Response;
  try {
    res = await fetch(endpoint() + "/v1/messages", {
      method: "POST", signal, redirect: "error",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21", "anthropic-beta": "server-side-fallback-2026-07-01" },
      // Caching: a retry, a continued search or the second half of a two-step request reads the same start again, cheaply.
      body: JSON.stringify({ ...body, stream: true, fallbacks: "default", cache_control: { type: "ephemeral" } }),
    });
  } catch (err) { if (signal.aborted) throw err; throw new AiError("network", "the Anthropic API could not be reached; check your internet connection"); }
  if (!res.ok || !res.body) {
    const said = await res.json().catch(() => null) as any;
    throw explain(res.status, String(said?.error?.message ?? ""));
  }
  const content: Json[] = [];
  const partial: string[] = [];
  let stop = "", usage: Json = {};
  const index = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < 1000;
  const block = (i: unknown): Json | undefined => (index(i) ? content[i] : undefined);
  const event = (e: Json) => {
    if (!e || typeof e !== "object") return;
    if (e.type === "message_start") usage = { ...e.message?.usage };
    else if (e.type === "content_block_start") { if (index(e.index) && e.content_block && typeof e.content_block === "object") { content[e.index] = { ...e.content_block }; partial[e.index] = ""; } }
    else if (e.type === "content_block_delta") {
      const b = block(e.index), d = e.delta ?? {};
      if (!b) return; // a delta for a block that never started: nothing to add it to
      if (d.type === "text_delta") b.text = (b.text ?? "") + String(d.text ?? "");
      else if (d.type === "thinking_delta") b.thinking = (b.thinking ?? "") + String(d.thinking ?? "");
      else if (d.type === "signature_delta") b.signature = (b.signature ?? "") + String(d.signature ?? "");
      else if (d.type === "citations_delta") b.citations = [...(Array.isArray(b.citations) ? b.citations : []), d.citation];
      else if (d.type === "input_json_delta") partial[e.index] += String(d.partial_json ?? "");
    } else if (e.type === "content_block_stop") {
      const b = block(e.index);
      if (b && partial[e.index]) { try { b.input = JSON.parse(partial[e.index]); } catch { throw new AiError("reply", "a tool call in the reply could not be read; try again"); } }
    } else if (e.type === "message_delta") { stop = e.delta?.stop_reason ?? stop; usage = { ...usage, ...e.usage }; }
    else if (e.type === "error") {
      const busy = /overloaded|api_error|rate_limit/.test(String(e.error?.type ?? "overloaded"));
      throw new AiError(busy ? "busy" : "reply", String(e.error?.message ?? "the API stopped with an error").slice(0, 200));
    }
  };
  /** One server-sent event. Anything unexpected in it is an unreadable reply, never a crash and never a "cut off". */
  const handle = (data: string) => {
    let e: Json;
    try { e = JSON.parse(data); } catch { throw unreadable(); }
    try { event(e); } catch (err) { throw err instanceof AiError ? err : unreadable(); }
  };
  const reader = (res.body as any)[Symbol.asyncIterator]();
  try {
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      let next: IteratorResult<Uint8Array>;
      try { next = await reader.next(); } catch (err) {
        if (signal.aborted) throw err;
        throw new AiError("network", "the connection to the Anthropic API was cut off; try again");
      }
      if (next.done) break;
      buffer += decoder.decode(next.value, { stream: true });
      for (let i; (i = buffer.search(/\r?\n\r?\n/)) >= 0;) {
        const chunk = buffer.slice(0, i);
        buffer = buffer.slice(i).replace(/^\r?\n\r?\n/, "");
        const data = chunk.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
        if (data) handle(data);
      }
    }
    if (!stop) throw new AiError("network", "the connection to the Anthropic API was cut off; try again");
    return { content, stop };
  } finally {
    count(priced(usage, body.model));
    reader.return?.().catch?.(() => {}); // stop reading a reply that is given up on
  }
}

const textOf = (content: Json[]) => content.filter((b) => b?.type === "text").map((b) => b.text).join("");

export const anthropicApi = (key: () => string | null, model: ModelFor): Engine => ({
  id: "api",
  async problem() { return key() ? null : "no API key has been added yet"; },
  async ask(a: Ask) {
    const k = key();
    if (!k) throw new AiError("setup", "no API key has been added yet");
    const time = AbortSignal.timeout(config.ai.timeout[a.purpose] * 1000);
    const signal = a.signal ? AbortSignal.any([time, a.signal]) : time;
    const base = { model: model(a.purpose) || config.ai.model, max_tokens: config.ai.maxTokens, system: a.system };
    const effort = config.ai.effort[a.purpose];
    let usage = noUsage();
    const seen: string[] = [];

    /** Sends a request, letting the API continue where a long run of searches paused. */
    const finish = async (body: Json): Promise<string> => {
      const messages = [...body.messages];
      for (let turn = 0; turn < 6; turn++) {
        const r = await request(k, { ...body, messages }, signal, (u) => { usage = addUsage(usage, u); });
        for (const b of r.content) if (b?.type === "web_search_tool_result" && Array.isArray(b.content)) for (const hit of b.content) if (typeof hit.url === "string") seen.push(hit.url);
        if (r.stop === "pause_turn") { messages.push({ role: "assistant", content: r.content.filter(Boolean) }); continue; }
        if (r.stop === "refusal") throw new AiError("declined", "the model declined this request");
        if (r.stop === "max_tokens") throw new AiError("reply", "the reply was cut off because it became too long");
        return textOf(r.content);
      }
      throw new AiError("reply", "the search did not come to an end; try again");
    };

    try {
      let prompt = a.prompt;
      if (a.web) {
        // First search and take notes, then turn the notes into data. Cited search text and a fixed reply format do not mix.
        const notes = await finish({
          ...base, output_config: { effort },
          tools: [{ type: "web_search_20260318", name: "web_search", max_uses: config.ai.maxSearches, allowed_callers: ["direct"] }],
          messages: [{ role: "user", content: `${a.prompt}\n\nSearch the web now and write your findings as detailed notes, with the address of the page behind each one. A later step turns the notes into the final reply.` }],
        });
        prompt = `${a.prompt}\n\nThe searching is done. These are your notes; base the reply on them:\n\n${notes}`;
      }
      const text = await finish({ ...base, output_config: { effort, format: { type: "json_schema", schema: closed(a.schema) } }, messages: [{ role: "user", content: prompt }] });
      let data: any;
      try { data = JSON.parse(text); } catch { throw new AiError("reply", "The reply was not in the expected form"); }
      return { data, usage, seen };
    } catch (err) {
      // Whatever went wrong, what was used so far goes along, so it is counted.
      if (a.signal?.aborted) throw new AiError("stopped", "Stopped", usage);
      if (time.aborted) throw new AiError("network", "the model took too long", usage);
      if (err instanceof AiError) { err.usage = usage; throw err; }
      throw Object.assign(err as object, { usage });
    }
  },
});
