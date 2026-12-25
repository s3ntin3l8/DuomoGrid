import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { createAttachmentStore, type AttachmentStore } from "../services/attachment-store.js";
import { assertSeparateFileDirs, attachmentDirOf } from "../services/user-files.js";

/** Register after `dbPlugin`. */
export const attachmentsPlugin = fp(async (app: FastifyInstance) => {
  assertSeparateFileDirs(app.config);
  const store = createAttachmentStore({ db: app.db, dir: attachmentDirOf(app.config), log: app.log });
  store.removeLeftovers();
  app.decorate("attachments", store);
});

declare module "fastify" {
  interface FastifyInstance {
    attachments: AttachmentStore;
  }
}
