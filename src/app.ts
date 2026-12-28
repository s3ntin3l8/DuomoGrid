import fs from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import sensible from "@fastify/sensible";
import fastifyStatic from "@fastify/static";
import proxyAddr from "@fastify/proxy-addr";
import { assertTrustedAuthHeader } from "./auth/guard.js";
import { envPlugin, parseTrustProxy, proxyAddressList } from "./plugins/env.js";
import { loggingPlugin, redactUrl, serializeRequest } from "./plugins/logging.js";
import { securityPlugin } from "./plugins/security.js";
import { dbPlugin } from "./plugins/db.js";
import { imagesPlugin } from "./plugins/images.js";
import { notifyPlugin } from "./plugins/notify.js";
import { assertNtfyUrl } from "./services/notify.js";
import { backupPlugin } from "./plugins/backup.js";
import { attachmentsPlugin } from "./plugins/attachments.js";
import { rootRoute } from "./routes/root.js";
import { healthRoute } from "./routes/health.js";
import { usersRoute } from "./routes/users.js";
import { listingsRoute } from "./routes/listings.js";
import { assumptionsRoute } from "./routes/assumptions.js";
import { rentIndexesRoute } from "./routes/rent-indexes.js";
import { eventsRoute } from "./routes/events.js";
import { calendarRoute } from "./routes/calendar.js";
import { attachmentsRoute } from "./routes/attachments.js";
import { checklistRoute } from "./routes/checklist.js";
import { financingOffersRoute } from "./routes/financing-offers.js";
import { duplicatesRoute } from "./routes/duplicates.js";
import { authRoute } from "./routes/auth.js";
import { aiRoute } from "./routes/ai.js";
import { conversationsRoute } from "./routes/conversations.js";
import { mcpRoute } from "./routes/mcp.js";
import { peopleRoute } from "./routes/people.js";
import { placesRoute } from "./routes/places.js";
import { reactionsRoute } from "./routes/reactions.js";

/** `logStream` takes the log lines instead of stdout, for tests that read them. */
export async function buildApp({ logStream }: { logStream?: { write(line: string): void } } = {}) {
  // Fastify fixes trustProxy at construction, before the env plugin runs, so it
  // is read from process.env like LOG_LEVEL. Set it in the container environment.
  // The same value is decorated for the guard: identity-header auth must not
  // re-parse the env and disagree with what Fastify actually trusted.
  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  const addresses = proxyAddressList(trustProxy);
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || "info",
      serializers: { req: serializeRequest },
      ...(logStream ? { stream: logStream } : {}),
    },
    trustProxy,
  });
  app.decorate("proxyAddresses", addresses);
  // Same matcher Fastify uses, compiled once. ::ffff: mapping stays in agreement.
  app.decorate("trustedPeer", addresses && addresses.length > 0 ? proxyAddr.compile([...addresses]) : null);

  // Fastify's own 404 writes the raw address into the log message, past the serializer.
  app.setNotFoundHandler((request, reply) => {
    request.log.info(`Route ${request.method}:${redactUrl(request.url)} not found`);
    return reply.code(404).send({ message: `Route ${request.method}:${request.url} not found`, error: "Not Found", statusCode: 404 });
  });

  await app.register(envPlugin);
  try {
    assertTrustedAuthHeader(app.config.TRUSTED_AUTH_HEADER);
    assertNtfyUrl(app.config.NTFY_URL);
  } catch (err) {
    await app.close();
    throw err;
  }
  await app.register(loggingPlugin);
  await app.register(sensible);
  await app.register(securityPlugin);
  await app.register(dbPlugin);
  await app.register(notifyPlugin);
  await app.register(imagesPlugin);
  await app.register(attachmentsPlugin);
  await app.register(backupPlugin);

  const assetsPath = path.resolve("web/dist/assets");
  if (fs.existsSync(assetsPath)) {
    await app.register(fastifyStatic, {
      root: assetsPath,
      prefix: "/assets/",
      decorateReply: false,
    });
  }
  // The desk's own fonts, copied from web/public/fonts.
  const fontsPath = path.resolve("web/dist/fonts");
  if (fs.existsSync(fontsPath)) {
    await app.register(fastifyStatic, {
      root: fontsPath,
      prefix: "/fonts/",
      decorateReply: false,
    });
  }
  // The desk's icons, open without a token like the page that names them.
  for (const [name, type] of [
    ["favicon.svg", "image/svg+xml"],
    ["apple-touch-icon.png", "image/png"],
  ] as const) {
    const file = path.resolve("web/dist", name);
    if (!fs.existsSync(file)) continue;
    app.get(`/${name}`, async (_request, reply) => {
      return reply.type(type).send(fs.readFileSync(file));
    });
  }

  await app.register(rootRoute);
  await app.register(healthRoute);
  await app.register(usersRoute);
  await app.register(listingsRoute);
  await app.register(eventsRoute);
  await app.register(calendarRoute);
  await app.register(attachmentsRoute);
  await app.register(checklistRoute);
  await app.register(financingOffersRoute);
  await app.register(duplicatesRoute);
  await app.register(assumptionsRoute);
  await app.register(rentIndexesRoute);
  await app.register(authRoute);
  await app.register(aiRoute);
  await app.register(conversationsRoute);
  await app.register(mcpRoute);
  await app.register(peopleRoute);
  await app.register(placesRoute);
  await app.register(reactionsRoute);

  return app;
}
