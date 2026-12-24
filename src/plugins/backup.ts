import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { createBackupService, newestBackupAt, type BackupService } from "../services/backup.js";
import { userFileDirs } from "../services/user-files.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Register after `dbPlugin`: close hooks run in reverse, so a backup stops before the database closes. */
export const backupPlugin = fp(async (app: FastifyInstance) => {
  const dir = app.config.BACKUP_DIR;
  const backup = dir
    ? createBackupService({ dir, keep: app.config.BACKUP_KEEP, fileDirs: userFileDirs(app.config), log: app.log })
    : null;
  app.decorate("backup", backup);
  if (!backup) return;

  let timer: NodeJS.Timeout | undefined;
  app.addHook("onReady", async () => {
    // Due a day after the newest copy, so restarts neither add copies nor stretch the gap between them.
    const newest = newestBackupAt(dir);
    const wait = newest === null ? 0 : Math.min(DAY_MS, Math.max(0, newest + DAY_MS - Date.now()));
    timer = setTimeout(() => {
      void backup.run();
      timer = setInterval(() => void backup.run(), DAY_MS);
      timer.unref();
    }, wait);
    timer.unref();
  });
  app.addHook("onClose", async () => {
    clearTimeout(timer);
    await backup.stop();
  });
});

declare module "fastify" {
  interface FastifyInstance {
    /** Null when `BACKUP_DIR` is empty. */
    backup: BackupService | null;
  }
}
