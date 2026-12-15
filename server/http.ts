// The security checks every request passes, and the one way a response leaves.
//
// - the Host header must be this server, which blocks DNS-rebinding attacks from web pages
// - changes must be JSON and same-origin, which blocks cross-site form posts
// - in a desktop window, every request must carry the session cookie that only the window was given
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { config } from "../core/config.ts";
import { AppError } from "../core/errors.ts";
import type { Json } from "../core/types.ts";

export function send(res: ServerResponse, status: number, body: string | Buffer, type = "application/json; charset=utf-8", extra: Record<string, string> = {}) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    "Referrer-Policy": "no-referrer",
    ...extra,
  });
  res.end(body);
}

export const sendJson = (res: ServerResponse, data: unknown) => send(res, 200, JSON.stringify(data));

export type Guard = { check(req: IncomingMessage, res: ServerResponse): boolean; readBody(req: IncomingMessage): Promise<Json> };

/** token: the one-time secret a desktop window opens with. Without one (npm start), there is no cookie check. */
export function createGuard(port: () => number, token: string | null): Guard {
  const hosts = () => [`localhost:${port()}`, `127.0.0.1:${port()}`];
  const session = randomBytes(32).toString("hex");
  const cookie = () => `studio-${port()}`;
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  let unused = token;

  return {
    /** Returns false when the request was already answered here. */
    check(req, res) {
      if (!hosts().includes(req.headers.host ?? "")) throw new AppError(403, "Unexpected Host header");
      if (!token) return true;
      const sent = (req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(cookie() + "="))?.slice(cookie().length + 1) ?? "";
      if (same(sent, session)) return true;
      const offered = new URL(req.url ?? "/", "http://localhost").searchParams.get("token") ?? "";
      if (req.method === "GET" && unused && same(offered, unused)) {
        unused = null; // works once; from here on the cookie counts
        send(res, 303, "", "text/plain", { Location: "/", "Set-Cookie": `${cookie()}=${session}; HttpOnly; SameSite=Strict; Path=/` });
        return false;
      }
      throw new AppError(403, "Open this from the app");
    },
    async readBody(req) {
      if (!(req.headers["content-type"] || "").startsWith("application/json")) throw new AppError(415, "Send JSON");
      const origin = req.headers.origin;
      if (origin && !hosts().includes(origin.replace(/^http:\/\//, ""))) throw new AppError(403, "Cross-site request refused");
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > config.maxBodyBytes) throw new AppError(413, "Request too large");
        chunks.push(chunk);
      }
      let body: unknown;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new AppError(400, "Body is not valid JSON"); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "Body must be a JSON object");
      return body as Json;
    },
  };
}
