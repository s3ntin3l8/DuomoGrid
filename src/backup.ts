/** One backup by hand: `npm run backup`. It may run next to the server. */
import fs from "node:fs";
import Fastify from "fastify";
import { closeDb, getDb } from "./db/client.js";
import { envPlugin } from "./plugins/env.js";
import { createBackupService } from "./services/backup.js";
import { userFileDirs } from "./services/user-files.js";

async function main(): Promise<boolean> {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL || "info" } });
  await app.register(envPlugin);
  const { BACKUP_DIR, BACKUP_KEEP, DATABASE_URL } = app.config;
  if (!BACKUP_DIR) {
    app.log.error("BACKUP_DIR is not set, so there is nowhere to back up to");
    return false;
  }
  // Opening a missing database would create an empty one and back that up.
  if (!fs.existsSync(DATABASE_URL.replace("file:", ""))) {
    app.log.error("There is no database at DATABASE_URL");
    return false;
  }
  getDb(DATABASE_URL);
  try {
    const backup = createBackupService({ dir: BACKUP_DIR, keep: BACKUP_KEEP, fileDirs: userFileDirs(app.config), log: app.log });
    return (await backup.run()) === "done";
  } finally {
    closeDb();
  }
}

process.exitCode = (await main()) ? 0 : 1;
