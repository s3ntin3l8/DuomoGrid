import fp from "fastify-plugin";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { createImageStore, type ImageStore } from "../services/image-store.js";

/** Register after `dbPlugin`: close hooks run in reverse, so downloads stop before the database closes. */
export const imagesPlugin = fp(async (app: FastifyInstance) => {
  const dir = app.config.IMAGE_DIR || path.join(path.dirname(app.config.DATABASE_URL.replace("file:", "")), "images");
  const images = createImageStore({ db: app.db, dir: path.resolve(dir), log: app.log });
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
