/**
 * The household's own files. A file is `<dir>/<listing_id>/<id>`; both ids come from rows the server wrote,
 * never from a request. Nothing here rewrites a finished file.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { getDb } from "../db/client.js";
import { attachments, listings } from "../db/schema.js";
import {
  ATTACHMENT_MAX_BYTES,
  LISTING_ATTACHMENTS_MAX_BYTES,
  matchesType,
  SIGNATURE_BYTES,
} from "../domain/attachments.js";
import { now } from "./clock.js";

export type Attachment = typeof attachments.$inferSelect;
export type Upload =
  | { kind: "ok"; attachment: Attachment }
  | { kind: "no-listing" | "empty" | "wrong-type" | "file-limit" | "listing-limit" };

const TEMPORARY = ".tmp";
// Startup cleanup touches only names this store writes, in case the directory holds anything else.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const LISTING_FOLDER = new RegExp(`^${UUID}$`);
const LEFTOVER = new RegExp(`^${UUID}\\.tmp$`);
const writeAll = promisify(fs.writeFile) as (fd: number, data: Buffer) => Promise<void>;

export type AttachmentStore = ReturnType<typeof createAttachmentStore>;

export function createAttachmentStore({ db, dir, log }: { db: ReturnType<typeof getDb>; dir: string; log: FastifyBaseLogger }) {
  const folderOf = (listingId: string) => path.join(dir, listingId);
  const fileOf = (listingId: string, id: string) => path.join(folderOf(listingId), id);
  const listingExists = (id: string) => db.select({ id: listings.id }).from(listings).where(eq(listings.id, id)).all().length > 0;
  const usedBy = (listingId: string) =>
    db
      .select()
      .from(attachments)
      .where(eq(attachments.listingId, listingId))
      .all()
      .reduce((sum, row) => sum + row.bytes, 0);

  function removeQuietly(listingId: string, target: string): void {
    try {
      fs.rmSync(target, { recursive: true, force: true });
    } catch {
      log.warn({ listingId, reason: "file could not be removed" }, "Attachment cleanup failed");
    }
  }

  function removeEmptyFolder(listingId: string): void {
    try {
      fs.rmdirSync(folderOf(listingId));
    } catch {
      // It holds other files, or is gone already.
    }
  }

  return {
    /** Temporary files of uploads that a stopped process never finished. */
    removeLeftovers(): void {
      let folders: fs.Dirent[];
      try {
        folders = fs.readdirSync(dir, { withFileTypes: true });
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
        throw err;
      }
      for (const folder of folders) {
        if (!folder.isDirectory() || !LISTING_FOLDER.test(folder.name)) continue;
        for (const name of fs.readdirSync(folderOf(folder.name))) {
          if (LEFTOVER.test(name)) removeQuietly(folder.name, fileOf(folder.name, name));
        }
        removeEmptyFolder(folder.name);
      }
    },

    /** Reads the body into a temporary file and renames it into place once it is complete and accepted. */
    async save(listingId: string, name: string, mime: string, body: Readable): Promise<Upload> {
      if (!listingExists(listingId)) return { kind: "no-listing" };
      const room = LISTING_ATTACHMENTS_MAX_BYTES - usedBy(listingId);
      const limit = Math.min(ATTACHMENT_MAX_BYTES, room);
      const tooLarge = (size: number): Upload => ({ kind: size > ATTACHMENT_MAX_BYTES ? "file-limit" : "listing-limit" });
      const id = crypto.randomUUID();
      const file = fileOf(listingId, id);
      const temporary = `${file}${TEMPORARY}`;
      // Synchronous with the check above, so a delete cannot slip in and leave the folder behind.
      fs.mkdirSync(folderOf(listingId), { recursive: true });
      const fd = fs.openSync(temporary, "wx");
      let stored = false;
      try {
        let size = 0;
        let head = Buffer.alloc(0);
        // Leaving the loop early must not destroy the request, or the answer could not be sent.
        for await (const chunk of body.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
          size += chunk.length;
          if (size > limit) return tooLarge(size);
          if (head.length < SIGNATURE_BYTES) {
            head = Buffer.concat([head, chunk.subarray(0, SIGNATURE_BYTES - head.length)]);
            if (head.length === SIGNATURE_BYTES && !matchesType(mime, head)) return { kind: "wrong-type" };
          }
          await writeAll(fd, chunk);
        }
        if (size === 0) return { kind: "empty" };
        if (!matchesType(mime, head)) return { kind: "wrong-type" };
        // No `await` from here to the insert: two uploads cannot both fit into the same room.
        if (!listingExists(listingId)) return { kind: "no-listing" };
        if (usedBy(listingId) + size > LISTING_ATTACHMENTS_MAX_BYTES) return { kind: "listing-limit" };
        const attachment: Attachment = { id, listingId, name, mime, bytes: size, createdAt: now().toISOString() };
        fs.renameSync(temporary, file);
        db.insert(attachments).values(attachment).run();
        stored = true;
        return { kind: "ok", attachment };
      } finally {
        fs.closeSync(fd);
        if (!stored) {
          removeQuietly(listingId, temporary);
          removeQuietly(listingId, file);
          removeEmptyFolder(listingId);
        }
      }
    },

    async read(listingId: string, id: string): Promise<Buffer | null> {
      try {
        return await fs.promises.readFile(fileOf(listingId, id));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },

    /** Call after the row is deleted. */
    removeFile(listingId: string, id: string): void {
      removeQuietly(listingId, fileOf(listingId, id));
      removeEmptyFolder(listingId);
    },

    /** Call after the listing's rows are deleted. */
    removeListing(listingId: string): void {
      removeQuietly(listingId, folderOf(listingId));
    },
  };
}
