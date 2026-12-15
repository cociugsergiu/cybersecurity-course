// Engine 1: the claude command the person installed and signed in to themselves.
// It runs with no tools (or only web search), no saved session, no outside servers, in an empty folder.
import { spawn, type ChildProcess } from "node:child_process";
import { access, constants, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { config } from "../config.ts";
import { AiError, type Ask, type Engine, type ModelFor, type Usage } from "./engine.ts";
import { closed } from "./schema.ts";

// A request still running must not go on by itself, and cost something, when the app closes.
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const c of children) c.kill(); });

let cachedBin: { at: number; bin: string | null } | null = null;

/** Find the command: an explicit override, then PATH, then the usual install folders. */
export async function findClaude(): Promise<string | null> {
  if (cachedBin && Date.now() - cachedBin.at < 60_000) return cachedBin.bin;
  const home = os.homedir();
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  const candidates = [
    process.env.COURSE_CLAUDE_BIN,
    ...(process.env.PATH ?? "").split(path.delimiter).filter((d) => path.isAbsolute(d)).map((d) => path.join(d, name)), // a relative entry would run whatever sits in the current folder
    path.join(home, ".local", "bin", name), path.join(home, ".claude", "local", name),
    "/opt/homebrew/bin/claude", "/usr/local/bin/claude",
  ].filter(Boolean) as string[];
  let bin: string | null = null;
  for (const c of candidates) {
    try { await access(c, constants.X_OK); bin = c; break; } catch { /* keep looking */ }
  }
  cachedBin = { at: Date.now(), bin };
  return bin;
}

/** The command line for one request. Web search only, never WebFetch: a page found by a search could otherwise make it
 *  open any address, with the prompt in hand. --safe-mode leaves out the person's own CLAUDE.md, hooks, plugins and skills. */
export function claudeArgs(a: Pick<Ask, "web" | "system" | "schema">, model: string): string[] {
  const tools = a.web ? "WebSearch" : "";
  const args = ["-p", "--safe-mode", "--tools", tools, "--strict-mcp-config", "--no-session-persistence", "--output-format", "json", "--system-prompt", a.system, "--json-schema", JSON.stringify(closed(a.schema))];
  if (a.web) args.push("--allowedTools", tools, "--permission-prompts", "none");
  if (model) args.push("--model", model);
  return args;
}

/** The JSON object in a reply that has text around it: from the first { to the last }, or "" if there is none. */
export function jsonIn(text: string): string {
  const from = text.indexOf("{"), to = text.lastIndexOf("}");
  return from < 0 || to < from ? "" : text.slice(from, to + 1);
}

// What the command gets from this app's environment: what it needs to find its sign-in (home folder, user, the macOS
// keychain goes by these), to run (PATH, temp folder, language, terminal), its own configuration (CLAUDE_*, and the cloud
// provider settings some people sign in through) and the network proxy. Nothing else: other programs' tokens and
// settings stay out. ANTHROPIC_API_KEY is already gone (server/main.ts); with it, the command would bill that key.
const KEEP = new Set(["HOME", "USER", "LOGNAME", "USERNAME", "PATH", "SHELL", "TERM", "COLORTERM", "LANG", "TZ", "TMPDIR", "TEMP", "TMP",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
  // Windows
  "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SYSTEMROOT", "SystemRoot", "WINDIR", "COMSPEC", "ComSpec", "PATHEXT", "HOMEDRIVE", "HOMEPATH", "PROGRAMFILES", "ProgramFiles", "PROGRAMDATA", "ProgramData"]);
const KEEP_PREFIX = /^(LC_|XDG_|CLAUDE_|ANTHROPIC_|AWS_|GOOGLE_|CLOUD_ML_|VERTEX_|BEDROCK_|AZURE_)/;

/** The environment the command runs in. A test stand-in named by COURSE_CLAUDE_BIN also gets its own FAKE_CLAUDE_* switches. */
export function claudeEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined || k === "ANTHROPIC_API_KEY") continue;
    if (KEEP.has(k) || KEEP_PREFIX.test(k) || (env.COURSE_CLAUDE_BIN && k.startsWith("FAKE_CLAUDE_"))) out[k] = v;
  }
  return out;
}

/** What one reply says it used. */
const usageOf = (envelope: any): Usage => {
  const u = envelope?.usage ?? {};
  return {
    input: (Number(u.input_tokens) || 0) + (Number(u.cache_read_input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0), output: Number(u.output_tokens) || 0,
    searches: Number(u.server_tool_use?.web_search_requests) || 0, cost: Number(envelope?.total_cost_usd) || 0,
  };
};

function run(bin: string, cwd: string, a: Ask, model: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const args = claudeArgs(a, model);
    const child = spawn(bin, args, { cwd, env: claudeEnv(), stdio: ["pipe", "pipe", "ignore"] });
    children.add(child);
    child.on("close", () => children.delete(child));
    let out = "", settled = false;
    const done = (fn: () => void) => { if (settled) return; settled = true; clearTimeout(timer); a.signal?.removeEventListener("abort", stop); fn(); };
    const stop = () => { child.kill(); done(() => reject(new AiError("stopped", "Stopped"))); };
    const timer = setTimeout(() => { child.kill(); done(() => reject(new AiError("network", "Claude Code took too long"))); }, config.ai.timeout[a.purpose] * 1000);
    if (a.signal?.aborted) return stop();
    a.signal?.addEventListener("abort", stop);
    child.stdout.on("data", (c) => { if (out.length < 2_000_000) out += c; });
    child.on("error", (e) => done(() => reject(new AiError("setup", e.message))));
    child.on("close", () => done(() => resolve(out)));
    child.stdin.on("error", () => {});
    child.stdin.end(a.prompt);
  });
}

export const claudeCommand = (model: ModelFor): Engine => ({
  id: "claude",
  async problem() {
    return (await findClaude()) ? null : "the claude command was not found on this computer; the Claude desktop app alone does not provide it";
  },
  async ask(a) {
    const bin = await findClaude();
    if (!bin) throw new AiError("setup", (await this.problem())!);
    const cwd = await mkdtemp(path.join(os.tmpdir(), "course-ai-"));
    try {
      const out = await run(bin, cwd, a, model(a.purpose));
      let envelope: any;
      try { envelope = JSON.parse(out); } catch { throw new AiError("reply", "Claude Code returned something unreadable"); }
      const usage = usageOf(envelope);
      if (envelope?.is_error) {
        const said = String(envelope.result ?? "Claude Code returned an error").slice(0, 200);
        throw /not logged in/i.test(said) ? new AiError("setup", "Claude Code is installed but not signed in; run claude in a terminal once and type /login", usage) : new AiError("busy", said, usage);
      }
      let data = envelope?.structured_output;
      if (data === undefined) {
        try { data = JSON.parse(jsonIn(String(envelope?.result))); } catch { throw new AiError("reply", "The reply was not in the expected form", usage); }
      }
      return { data, seen: [], usage };
    } finally {
      await rm(cwd, { recursive: true, force: true }).catch(() => {});
    }
  },
});
