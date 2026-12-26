import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { createNotifier, type Notifier } from "../services/notify.js";

/** Register after `dbPlugin`: close hooks run in reverse, so nothing is sent once the database closes. */
export const notifyPlugin = fp(async (app: FastifyInstance) => {
  const notify = createNotifier({
    db: app.db,
    url: app.config.NTFY_URL,
    token: app.config.NTFY_TOKEN,
    publicUrl: app.config.PUBLIC_URL,
    log: app.log,
  });
  app.decorate("notify", notify);
  app.addHook("onClose", async () => {
    notify.stop();
  });
});

declare module "fastify" {
  interface FastifyInstance {
    notify: Notifier;
  }
}
