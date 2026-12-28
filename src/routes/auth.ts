import type { FastifyError, FastifyInstance, FastifyReply } from "fastify";
import { installIngestGuard, proxyAuthEnabled } from "../auth/guard.js";
import { createPairCodes } from "../auth/pair-code.js";

export async function authRoute(app: FastifyInstance) {
  // Unguarded on purpose. The desk asks this before it has a token. The body is
  // only the mode: no listings, no username, no header name.
  app.get("/auth/session", async () => {
    return { mode: proxyAuthEnabled(app) ? "proxy" : "token" };
  });

  const pairCodes = createPairCodes();

  // Guard these paths only. A prefix of `/auth` would also lock `/auth/session` and `/auth/claim`.
  // The prefix match takes `/auth/pair-code` in too.
  // The extension stores the origin of the tab it paired from, not a host derived here.
  installIngestGuard(app, "/auth/pair");
  app.post("/auth/pair", async () => {
    return { ingestToken: app.config.INGEST_TOKEN };
  });

  // The desk shows this code as a QR code, so a phone never needs the token typed in.
  app.post("/auth/pair-code", async (_request, reply) => {
    if (proxyAuthEnabled(app)) return reply.code(409).send({ error: "This server signs in through a proxy. The address is enough." });
    return pairCodes.create();
  });

  // Unguarded on purpose: a phone trades the code for the token. Its path must never start with `/auth/pair`,
  // or the guard above would take it. Every refusal is the same 404.
  await app.register(async (claim) => {
    const refuse = (reply: FastifyReply) => reply.code(404).send({ error: "No such pairing code." });

    // A body the parser turns away (not JSON, another type, too large) must not answer differently.
    claim.setErrorHandler((error: FastifyError, _request, reply) => {
      const status = error.statusCode ?? 500;
      if (status === 429 || status >= 500) return reply.send(error);
      return refuse(reply);
    });

    claim.post("/auth/claim", { bodyLimit: 1024, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (request, reply) => {
      const code = (request.body as { code?: unknown } | null | undefined)?.code;
      if (proxyAuthEnabled(app) || typeof code !== "string" || !pairCodes.claim(code)) return refuse(reply);
      return { ingestToken: app.config.INGEST_TOKEN };
    });
  });
}
