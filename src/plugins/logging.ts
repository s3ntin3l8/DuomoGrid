import fp from "fastify-plugin";
import type { FastifyInstance, FastifyRequest } from "fastify";

const MAX_DECODE_ROUNDS = 8;

/**
 * The address of the calendar feed is its key, so no part of it may reach the log. Anything that
 * mentions the path, misspelt, encoded or unmatched, is replaced whole. Encoding can be nested, so
 * every stage of undoing it is checked: a stray % can swallow the word again in a later round. Only
 * ASCII escapes are undone, so a % before the literal "ca" cannot swallow it in the same round that
 * spells out the rest. An address still changing after the last round is replaced too.
 */
export function redactUrl(url: string): string {
  let decoded = url;
  for (let round = 0; round < MAX_DECODE_ROUNDS; round++) {
    if (/calendar/i.test(decoded)) return "/calendar/[redacted]";
    const next = decoded.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    if (next === decoded) return url;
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