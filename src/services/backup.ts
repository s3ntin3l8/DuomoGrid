/**
 * Backups of the database and the user's files. `BACKUP_DIR` holds:
 *
 * - `duomogrid-<UTC timestamp>.db`: a copy of the database;
 * - `duomogrid-<UTC timestamp>.files.json`: the files that copy goes with, relative to `files/`;
 * - `files/<directory name>/…`: the files themselves, each copied once;
 * - `duomogrid.lock`: keeps the server and `npm run backup` from running at the same time.
 *
 * Only a file that a manifest names is ever deleted, so anything else in the directory is left alone.
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { FastifyBaseLogger } from "fastify";
import { backupDb } from "../db/client.js";

const STAMP = String.raw`(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)`;
const DATABASE_COPY = new RegExp(`^duomogrid-${STAMP}\\.db$`);
const MANIFEST = new RegExp(`^duomogrid-${STAMP}\\.files\\.json$`);
const LEFTOVER = new RegExp(`^duomogrid-${STAMP}\\.(db\\.tmp|db\\.tmp-journal|files\\.json\\.tmp)$`);
const COPYING = ".duomogrid-tmp";

export type BackupResult = "done" | "busy" | "cancelled" | "failed";

const copyName = (stamp: string) => `duomogrid-${stamp}.db`;
const manifestName = (stamp: string) => `duomogrid-${stamp}.files.json`;
const stampOf = (date: Date) => date.toISOString().replace(/[:.]/g, "-");
const codeOf = (err: unknown) => (err as NodeJS.ErrnoException).code;

function stamps(names: string[], pattern: RegExp): string[] {
  return names.flatMap((name) => pattern.exec(name)?.[1] ?? []).sort();
}

/** When the newest database copy was started, or null without one. */
export function newestBackupAt(backupDir: string): number | null {
  let names: string[];
  try {
    names = fs.readdirSync(backupDir);
  } catch {
    return null;
  }
  const newest = stamps(names, DATABASE_COPY).at(-1);
  return newest ? Date.parse(newest.replace(/T(\d{2})-(\d{2})-(\d{2})-/, "T$1:$2:$3.")) : null;
}

/** The regular files below `dir`, as `/`-separated paths. A directory that is missing holds none. */
async function filesBelow(dir: string, prefix: string): Promise<string[]> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (codeOf(err) === "ENOENT") return [];
    throw err;
  }
  const found: string[] = [];
  for (const entry of entries) {
    const relative = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(await filesBelow(path.join(dir, entry.name), relative)));
    // `.tmp` is a file the image store is still writing.
    else if (entry.isFile() && !entry.name.endsWith(".tmp")) found.push(relative);
  }
  return found;
}

function writeManifest(backupDir: string, stamp: string, files: Iterable<string>): void {
  const target = path.join(backupDir, manifestName(stamp));
  fs.writeFileSync(`${target}.tmp`, JSON.stringify([...files]));
  fs.renameSync(`${target}.tmp`, target);
}

/** The paths a manifest names, or null when it cannot be trusted. */
function readManifest(backupDir: string, stamp: string): string[] | null {
  try {
    const value: unknown = JSON.parse(fs.readFileSync(path.join(backupDir, manifestName(stamp)), "utf8"));
    const inside = (item: unknown) =>
      typeof item === "string" && item.split("/").every((part) => part !== "" && part !== "." && part !== "..");
    return Array.isArray(value) && value.every(inside) ? (value as string[]) : null;
  } catch {
    return null;
  }
}

function checkIntegrity(file: string): void {
  const copy = new Database(file, { readonly: true });
  try {
    const result = copy.pragma("integrity_check", { simple: true });
    if (result !== "ok") throw new Error(`The database copy failed its integrity check: ${String(result)}`);
  } finally {
    copy.close();
  }
}

export type BackupService = ReturnType<typeof createBackupService>;

export function createBackupService({
  dir,
  keep,
  fileDirs,
  log,
}: {
  dir: string;
  keep: number;
  fileDirs: readonly string[];
  log: FastifyBaseLogger;
}) {
  const backupDir = path.resolve(dir);
  const filesDir = path.join(backupDir, "files");
  const stopping = new AbortController();
  const { signal } = stopping;
  let running: Promise<BackupResult> | null = null;

  /** Copies the files that are not in the backup yet, after naming all of them in the manifest. */
  async function copyFiles(stamp: string, listed: Set<string>): Promise<{ count: number; bytes: number }> {
    const sources = new Map<string, string>();
    for (const source of fileDirs) {
      const name = path.basename(source);
      for (const relative of await filesBelow(source, name)) {
        sources.set(relative, path.join(source, relative.slice(name.length + 1)));
        listed.add(relative);
      }
    }
    // Written first, so the files of a run that fails can still be cleared away by a later one.
    writeManifest(backupDir, stamp, listed);

    const copied = { count: 0, bytes: 0 };
    for (const [relative, source] of sources) {
      signal.throwIfAborted();
      const target = path.join(filesDir, relative);
      if (fs.existsSync(target)) continue;
      const temporary = `${target}${COPYING}`;
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      try {
        await fs.promises.copyFile(source, temporary);
        await fs.promises.rename(temporary, target);
      } catch (err) {
        fs.rmSync(temporary, { force: true });
        // Deleted while the run was going on.
        if (codeOf(err) === "ENOENT" && !fs.existsSync(source)) continue;
        throw err;
      }
      copied.count += 1;
      copied.bytes += fs.statSync(target).size;
    }
    return copied;
  }

  function removeFile(relative: string): void {
    const target = path.join(filesDir, relative);
    fs.rmSync(target, { force: true });
    fs.rmSync(`${target}${COPYING}`, { force: true });
    // Up to, but never including, `files/<directory name>`.
    for (let parent = path.dirname(target); path.dirname(parent) !== filesDir && parent !== filesDir; parent = path.dirname(parent)) {
      try {
        fs.rmdirSync(parent);
      } catch {
        return;
      }
    }
  }

  /** Deletes the oldest copies beyond `keep`, then the files that no remaining copy goes with. */
  function prune(current: string): void {
    const names = fs.readdirSync(backupDir);
    const copies = stamps(names, DATABASE_COPY);
    // The copy just made stays even if the clock was once ahead and older names sort after it.
    const others = copies.filter((stamp) => stamp !== current);
    const kept = new Set([current, ...others.slice(Math.max(0, others.length - (keep - 1)))]);
    for (const stamp of copies) if (!kept.has(stamp)) fs.rmSync(path.join(backupDir, copyName(stamp)), { force: true });

    const needed = new Set<string>();
    for (const stamp of kept) {
      const files = readManifest(backupDir, stamp);
      if (!files) {
        log.warn({ copy: copyName(stamp) }, "Backup file list is missing or unreadable, so no backed up file is deleted");
        return;
      }
      for (const file of files) needed.add(file);
    }
    for (const stamp of stamps(names, MANIFEST)) {
      if (kept.has(stamp)) continue;
      const files = readManifest(backupDir, stamp);
      if (!files) continue;
      for (const file of files) if (!needed.has(file)) removeFile(file);
      fs.rmSync(path.join(backupDir, manifestName(stamp)), { force: true });
    }
  }

  async function copyEverything(): Promise<void> {
    const started = Date.now();
    const stamp = stampOf(new Date(started));
    const target = path.join(backupDir, copyName(stamp));
    const temporary = `${target}.tmp`;
    for (const name of fs.readdirSync(backupDir)) {
      if (LEFTOVER.test(name)) fs.rmSync(path.join(backupDir, name), { force: true });
    }
    const listed = new Set<string>();
    let databaseBytes: number;
    let files: { count: number; bytes: number };
    try {
      files = await copyFiles(stamp, listed);
      signal.throwIfAborted();
      await backupDb(temporary, signal);
      checkIntegrity(temporary);
      // Again for what was saved while the database was copied.
      const late = await copyFiles(stamp, listed);
      files = { count: files.count + late.count, bytes: files.bytes + late.bytes };
      signal.throwIfAborted();
      databaseBytes = fs.statSync(temporary).size;
      fs.renameSync(temporary, target);
    } finally {
      fs.rmSync(temporary, { force: true });
      fs.rmSync(`${temporary}-journal`, { force: true });
    }
    log.info(
      { file: target, databaseBytes, filesCopied: files.count, fileBytes: files.bytes, durationMs: Date.now() - started },
      "Backup finished",
    );
    try {
      prune(stamp);
    } catch (err) {
      log.error({ err }, "Backup finished, but old backups could not be deleted");
    }
  }

  async function locked(): Promise<BackupResult> {
    let lock: Database.Database | null = null;
    try {
      signal.throwIfAborted();
      fs.mkdirSync(backupDir, { recursive: true });
      // An SQLite lock is released by the system when its process dies, so it never goes stale.
      lock = new Database(path.join(backupDir, "duomogrid.lock"), { timeout: 0 });
      lock.exec("BEGIN EXCLUSIVE");
      await copyEverything();
      return "done";
    } catch (err) {
      if (signal.aborted) {
        log.info("Backup cancelled");
        return "cancelled";
      }
      if (codeOf(err) === "SQLITE_BUSY" && lock && !lock.inTransaction) {
        log.warn("Another backup is running");
        return "busy";
      }
      log.error({ err }, "Backup failed");
      return "failed";
    } finally {
      lock?.close();
    }
  }

  return {
    /** Makes one backup, or joins the one already running. Never rejects. */
    run(): Promise<BackupResult> {
      running ??= locked().finally(() => {
        running = null;
      });
      return running;
    },

    /** Cancels a running backup and resolves once it has let go of the database. */
    async stop(): Promise<void> {
      stopping.abort();
      await running;
    },
  };
}
