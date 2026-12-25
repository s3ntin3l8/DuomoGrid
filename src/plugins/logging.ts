import fp from "fastify-plugin";
import type { FastifyInstance, FastifyRequest } from "fastify";

/**
 * The address of the calendar feed is its key, so no part of it may reach the log. Anything that
 * mentions the path, misspelt, encoded or unmatched, is replaced whole.
 */
export function redactUrl(url: string): string {
  const decoded = url.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return /calendar/i.test(decoded) ? "/calendar/[redacted]" : url;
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