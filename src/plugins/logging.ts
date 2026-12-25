import fp from "fastify-plugin";
import type { FastifyInstance, FastifyRequest } from "fastify";

const MAX_DECODE_ROUNDS = 8;

/**
 * The address of the calendar feed is its key, so no part of it may reach the log. Anything that
 * mentions the path, misspelt, encoded or unmatched, is replaced whole. Encoding can be nested, so
 * it is undone until nothing changes; an address still changing after the last round is replaced too.
 */
export function redactUrl(url: string): string {
  let decoded = url;
  for (let round = 0; round < MAX_DECODE_ROUNDS; round++) {
    const next = decoded.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    if (next === decoded) return /calendar/i.test(decoded) ? "/calendar/[redacted]" : url;
    decoded = next;
  }
  return "/calendar/[redacted]";
}

/** Fastify's request serializer, with the address redacted. */
export function serializeRequest(request: FastifyRequest) {
  return {
    method: request.method,
    url: redactUrl(request.url),
    version: request.headers?.["accept-version"] as string | undefined,
    host: request.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort,
  };
}

export const loggingPlugin = fp(async (app: FastifyInstance) => {
  app.log.level = app.config.LOG_LEVEL;
  app.log.info({ msg: "Logging configured", level: app.config.LOG_LEVEL });
});