/**
 * Server copies of listing photos and floor plans. After a save the server downloads each image once, from the
 * hosts in `IMAGE_HOSTS` only, so it survives the portal delisting the home. It never requests a listing page.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { getDb } from "../db/client.js";
import { listingImages, listings } from "../db/schema.js";
import { imageUrlOf } from "../domain/ingest.js";
import type { ImageRef } from "../domain/types.js";

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const LISTING_MAX_BYTES = 60 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

type Download =
  | { kind: "ok"; mime: string; data: Buffer }
  | { kind: "too-large" }
  /** `stop` ends the listing's job: the CDN is refusing requests. */
  | { kind: "failed"; reason: string; stop?: boolean };

function discard(response: Response): void {
  response.body?.cancel().catch(() => {});
}

/** Reads at most `limit` bytes, whatever `content-length` claims or leaves out. */
async function readCapped(response: Response, limit: number): Promise<Buffer | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, size);
    size += value.byteLength;
    if (size > limit) {
      reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
}

async function download(raw: string, limit: number, signal: AbortSignal): Promise<Download> {
  const url = imageUrlOf(raw);
  if (!url) return { kind: "failed", reason: "address not allowed" };
  try {
    // A redirect could leave the allowed hosts, so none is followed. No cookies, and no browser headers.
    const response = await fetch(url.href, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    const mime = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (response.status !== 200 || response.redirected) {
      discard(response);
      const stop = response.status === 403 || response.status === 429;
      return { kind: "failed", reason: `status ${response.status}`, stop };
    }
    if (!MIME_TYPES.has(mime)) {
      discard(response);
      return { kind: "failed", reason: "content type not accepted" };
    }
    if (Number(response.headers.get("content-length")) > limit) {
      discard(response);
      return { kind: "too-large" };
    }
    const data = await readCapped(response, limit);
    if (!data) return { kind: "too-large" };
    if (data.length === 0) return { kind: "failed", reason: "empty response" };
    return { kind: "ok", mime, data };
  } catch (err) {
    // The error text can carry the address, so only its class is reported.
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return { kind: "failed", reason: timedOut ? "timed out" : "request failed" };
  }
}

export type ImageStore = ReturnType<typeof createImageStore>;

export function createImageStore({ db, dir, log }: { db: ReturnType<typeof getDb>; dir: string; log: FastifyBaseLogger }) {
  type Job = { controller: AbortController; again: boolean; done: Promise<void> };
  const jobs = new Map<string, Job>();
  let stopped = false;

  const folderOf = (listingId: string) => path.join(dir, listingId);
  const fileOf = (listingId: string, imageId: string) => path.join(folderOf(listingId), imageId);
  const copiesOf = (listingId: string) => db.select().from(listingImages).where(eq(listingImages.listingId, listingId)).all();

  /** The stored image list, or null when the listing is gone. */
  function listedUrls(listingId: string): string[] | null {
    const row = db.select({ imagesJson: listings.imagesJson }).from(listings).where(eq(listings.id, listingId)).all()[0];
    if (!row) return null;
    try {
      return (JSON.parse(row.imagesJson ?? "[]") as ImageRef[]).map((image) => image.url);
    } catch {
      return [];
    }
  }

  function removeQuietly(listingId: string, target: string): void {
    try {
      fs.rmSync(target, { recursive: true, force: true });
    } catch {
      log.warn({ listingId, reason: "file could not be removed" }, "Image copy cleanup failed");
    }
  }

  /**
   * Synchronous from the check to the insert, so no delete or save can run in between and leave a file without
   * a row.
   */
  function keep(listingId: string, url: string, mime: string, data: Buffer): void {
    if (!listedUrls(listingId)?.includes(url)) return;
    const id = crypto.randomUUID();
    const file = fileOf(listingId, id);
    const temporary = `${file}.tmp`;
    try {
      fs.mkdirSync(folderOf(listingId), { recursive: true });
      fs.writeFileSync(temporary, data);
      fs.renameSync(temporary, file);
      db.insert(listingImages)
        .values({ id, listingId, url, mime, bytes: data.length, createdAt: new Date().toISOString() })
        .run();
    } catch {
      removeQuietly(listingId, temporary);
      removeQuietly(listingId, file);
      log.warn({ listingId, reason: "copy could not be stored" }, "Image download failed");
    }
  }

  /** One image at a time. A URL is tried once per pass; the next save tries a failed one again. */
  async function pass(listingId: string, signal: AbortSignal): Promise<void> {
    const tried = new Set<string>();
    while (!signal.aborted) {
      const copies = copiesOf(listingId);
      const have = new Set(copies.map((copy) => copy.url));
      const url = listedUrls(listingId)?.find((item) => !have.has(item) && !tried.has(item));
      if (url === undefined) return;
      tried.add(url);
      const remaining = LISTING_MAX_BYTES - copies.reduce((sum, copy) => sum + copy.bytes, 0);
      const result: Download =
        remaining > 0 ? await download(url, Math.min(IMAGE_MAX_BYTES, remaining), signal) : { kind: "too-large" };
      if (signal.aborted) return;
      if (result.kind === "ok") {
        keep(listingId, url, result.mime, result.data);
        continue;
      }
      const full = result.kind === "too-large" && remaining < IMAGE_MAX_BYTES;
      const reason = full ? "listing size limit" : result.kind === "too-large" ? "image size limit" : result.reason;
      log.warn({ listingId, reason }, "Image download failed");
      if (full || (result.kind === "failed" && result.stop)) return;
    }
  }

  async function run(listingId: string, job: Job): Promise<void> {
    try {
      do {
        job.again = false;
        await pass(listingId, job.controller.signal);
      } while (job.again && !job.controller.signal.aborted);
    } catch {
      log.warn({ listingId, reason: "unexpected error" }, "Image download failed");
    } finally {
      // In the same tick as the last `again` check, so a save cannot slip between them and be lost.
      jobs.delete(listingId);
    }
  }

  return {
    /** Starts the listing's download job, or tells the running one that a save arrived. Never waits. */
    sync(listingId: string): void {
      if (stopped) return;
      const running = jobs.get(listingId);
      if (running) {
        running.again = true;
        return;
      }
      const job: Job = { controller: new AbortController(), again: false, done: Promise.resolve() };
      jobs.set(listingId, job);
      job.done = run(listingId, job);
    },

    /** Removes the copies of URLs the listing no longer names. */
    prune(listingId: string, urls: readonly string[]): void {
      for (const copy of copiesOf(listingId)) {
        if (urls.includes(copy.url)) continue;
        db.delete(listingImages).where(eq(listingImages.id, copy.id)).run();
        removeQuietly(listingId, fileOf(listingId, copy.id));
      }
    },

    /** Call after the listing's rows are deleted. */
    remove(listingId: string): void {
      jobs.get(listingId)?.controller.abort();
      removeQuietly(listingId, folderOf(listingId));
    },

    async read(listingId: string, imageId: string): Promise<Buffer | null> {
      try {
        return await fs.promises.readFile(fileOf(listingId, imageId));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },

    /** Resolves when no download is running. */
    async idle(): Promise<void> {
      while (jobs.size > 0) await Promise.all([...jobs.values()].map((job) => job.done));
    },

    async stop(): Promise<void> {
      stopped = true;
      for (const job of jobs.values()) job.controller.abort();
      await this.idle();
    },
  };
}
