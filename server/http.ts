// The security checks every request passes, and the one way a response leaves.
//
// - the Host header must be this server, which blocks DNS-rebinding attacks from web pages
// - API requests must come from this app's own page (or from no page at all, like curl), which blocks other sites,
//   and other servers on this machine, from reading or changing anything; changes must also be JSON
// - every response tells the browser it is for this page only (CORP, COOP), so other sites cannot embed or open it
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
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    ...extra,
  });
  res.end(body);
}

export const sendJson = (res: ServerResponse, data: unknown) => send(res, 200, JSON.stringify(data));

export type Guard = {
  /** Throws (403) unless the request may be answered. api: the request is for /api/, which only this app's page may use. */
  check(req: IncomingMessage, api: boolean): void;
  readBody(req: IncomingMessage, limit?: number): Promise<Json>;
};

export function createGuard(port: () => number): Guard {
  const hosts = () => [`localhost:${port()}`, `127.0.0.1:${port()}`];

  return {
    check(req, api) {
      if (!hosts().includes(req.headers.host ?? "")) throw new AppError(403, "Unexpected Host header");
      if (!api) return; // the page itself may be opened from a link anywhere
      // Browsers say where a request comes from. "same-site" is another port on this machine: not this app either.
      // No header at all is a program like curl, which a web page cannot be.
      const site = req.headers["sec-fetch-site"];
      if (site === "cross-site" || site === "same-site") throw new AppError(403, "Cross-site request refused");
      const origin = req.headers.origin;
      if (origin !== undefined && !hosts().some((h) => origin === `http://${h}`)) throw new AppError(403, "Cross-site request refused");
    },
    async readBody(req, limit = config.maxBodyBytes) {
      if (!(req.headers["content-type"] || "").startsWith("application/json")) throw new AppError(415, "Send JSON");
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) throw new AppError(413, "Request too large");
        chunks.push(chunk);
      }
      let body: unknown;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new AppError(400, "Body is not valid JSON"); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "Body must be a JSON object");
      return body as Json;
    },
  };
}
