import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { createImageStore, type ImageStore } from "../services/image-store.js";
import { imageDirOf } from "../services/user-files.js";

/** Register after `dbPlugin`: close hooks run in reverse, so downloads stop before the database closes. */
export const imagesPlugin = fp(async (app: FastifyInstance) => {
  const images = createImageStore({ db: app.db, dir: imageDirOf(app.config), log: app.log });
  app.decorate("images", images);
  app.addHook("onClose", async () => {
    await images.stop();
  });
});

declare module "fastify" {
  interface FastifyInstance {
    images: ImageStore;
  }
}
