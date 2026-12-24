import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listingImages, listings } from "../../src/db/schema.js";

type App = Awaited<ReturnType<typeof buildApp>>;

const DATABASE_COPY = /^duomogrid-.*Z\.db$/;

describe("backup", () => {
  let root: string;
  let backupDir: string;
  let app: App | undefined;
  const imageDir = () => process.env.IMAGE_DIR as string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-backup-"));
    backupDir = path.join(root, "backups");
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    delete process.env.BACKUP_DIR;
    delete process.env.BACKUP_KEEP;
    fs.rmSync(root, { recursive: true, force: true });
    for (const name of fs.readdirSync(imageDir())) fs.rmSync(path.join(imageDir(), name), { recursive: true });
  });

  async function start(env: Record<string, string> = {}): Promise<App> {
    Object.assign(process.env, { BACKUP_DIR: backupDir, ...env });
    app = await buildApp();
    app.db.delete(listingImages).run();
    app.db.delete(listings).run();
    return app;
  }

  function store(current: App, id: string, bytes: string): void {
    const now = new Date().toISOString();
    current.db
      .insert(listings)
      .values({ id, source: "manual", sourceUrl: `https://example.test/${id}`, title: id, offer: "buy", city: "Ulm", propertyType: "apartment", createdAt: now, updatedAt: now })
      .run();
    fs.mkdirSync(path.join(imageDir(), id), { recursive: true });
    fs.writeFileSync(path.join(imageDir(), id, `${id}-image`), bytes);
    current.db
      .insert(listingImages)
      .values({ id: `${id}-image`, listingId: id, url: `https://example.test/${id}.jpg`, mime: "image/jpeg", bytes: bytes.length, createdAt: now })
      .run();
  }

  function drop(current: App, id: string): void {
    current.db.delete(listingImages).where(eq(listingImages.listingId, id)).run();
    current.db.delete(listings).where(eq(listings.id, id)).run();
    fs.rmSync(path.join(imageDir(), id), { recursive: true });
  }

  const copies = () => fs.readdirSync(backupDir).filter((name) => DATABASE_COPY.test(name)).sort();
  const backedUp = (id: string) => path.join(backupDir, "files", path.basename(imageDir()), id, `${id}-image`);

  function query(copy: string, sql: string): unknown[] {
    const db = new Database(path.join(backupDir, copy), { readonly: true });
    try {
      expect(db.pragma("integrity_check", { simple: true })).toBe("ok");
      return db.prepare(sql).all();
    } finally {
      db.close();
    }
  }

  /** Two runs within a millisecond would share a name. */
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

  it("copies the same rows and file bytes", async () => {
    const current = await start();
    store(current, "a", "jpeg-a");

    expect(await current.backup?.run()).toBe("done");

    expect(copies()).toHaveLength(1);
    expect(query(copies()[0], "select id, title from listings")).toEqual([{ id: "a", title: "a" }]);
    expect(query(copies()[0], "select id, listing_id from listing_images")).toEqual([{ id: "a-image", listing_id: "a" }]);
    expect(fs.readFileSync(backedUp("a"), "utf8")).toBe("jpeg-a");
    expect(fs.readdirSync(backupDir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("keeps the copy whole when the database is written during the run", async () => {
    const current = await start();
    store(current, "a", "jpeg-a");
    current.db.update(listings).set({ notes: "x".repeat(4_000_000) }).run();

    let finished = false;
    const run = current.backup!.run().finally(() => (finished = true));
    let writes = 0;
    while (!finished) {
      if (fs.existsSync(backupDir) && fs.readdirSync(backupDir).some((name) => name.endsWith(".db.tmp"))) {
        writes += 1;
        current.db.update(listings).set({ title: `write ${writes}` }).run();
      }
      await new Promise((resolve) => setImmediate(resolve));
    }

    expect(await run).toBe("done");
    expect(writes).toBeGreaterThan(1);
    const [row] = query(copies()[0], "select title, length(notes) as length from listings") as { title: string; length: number }[];
    expect(row.length).toBe(4_000_000);
    expect(row.title).toMatch(/^(a|write \d+)$/);
  });

  it("keeps 2 of 3 and deletes exactly the files only the oldest needed", async () => {
    const current = await start({ BACKUP_KEEP: "2" });
    store(current, "shared", "s");
    store(current, "old", "o");
    await current.backup?.run();
    const [oldest] = copies();
    const foreign = [path.join(backupDir, "notes.txt"), path.join(backupDir, "duomogrid-manual.db"), path.join(backupDir, "files", "mine")];
    for (const file of foreign) fs.writeFileSync(file, "mine");

    drop(current, "old");
    await tick();
    await current.backup?.run();
    expect(fs.existsSync(backedUp("old"))).toBe(true);

    store(current, "new", "n");
    await tick();
    await current.backup?.run();

    expect(copies().filter((name) => name !== "duomogrid-manual.db")).toHaveLength(2);
    expect(copies()).not.toContain(oldest);
    expect(fs.existsSync(path.dirname(backedUp("old")))).toBe(false);
    expect(fs.existsSync(backedUp("shared"))).toBe(true);
    expect(fs.existsSync(backedUp("new"))).toBe(true);
    for (const file of foreign) expect(fs.existsSync(file)).toBe(true);
  });

  it("deletes no older backup when a run fails", async () => {
    const current = await start({ BACKUP_KEEP: "1" });
    store(current, "a", "a");
    await current.backup?.run();
    const before = copies();
    drop(current, "a");
    // A directory where the next copy of this file belongs makes the run fail.
    store(current, "b", "b");
    fs.mkdirSync(path.dirname(path.dirname(backedUp("b"))), { recursive: true });
    fs.writeFileSync(path.dirname(backedUp("b")), "in the way");
    const error = vi.spyOn(current.log, "error");
    await tick();

    expect(await current.backup?.run()).toBe("failed");

    expect(error).toHaveBeenCalled();
    expect(copies()).toEqual(before);
    expect(fs.existsSync(backedUp("a"))).toBe(true);
    expect(fs.readdirSync(backupDir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("logs an error for an unwritable directory and stays healthy", async () => {
    fs.writeFileSync(path.join(root, "file"), "");
    const current = await start({ BACKUP_DIR: path.join(root, "file", "backups") });
    const error = vi.spyOn(current.log, "error");

    expect(await current.backup?.run()).toBe("failed");

    expect(error).toHaveBeenCalled();
    expect((await current.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
  });

  it("runs at start only when the newest copy is older than a day", async () => {
    const current = await start();
    await current.ready();
    await vi.waitFor(() => expect(copies()).toHaveLength(1));
    await current.close();

    app = await buildApp();
    await app.ready();
    await tick();
    expect(copies()).toHaveLength(1);
    await app.close();

    fs.renameSync(path.join(backupDir, copies()[0]), path.join(backupDir, "duomogrid-2020-01-01T00-00-00-000Z.db"));
    app = await buildApp();
    await app.ready();
    await vi.waitFor(() => expect(copies()).toHaveLength(2));
  });

  it("does not run next to another process's backup", async () => {
    const current = await start();
    fs.mkdirSync(backupDir);
    const other = new Database(path.join(backupDir, "duomogrid.lock"));
    other.exec("BEGIN EXCLUSIVE");
    try {
      expect(await current.backup?.run()).toBe("busy");
      expect(copies()).toEqual([]);
    } finally {
      other.close();
    }
    expect(await current.backup?.run()).toBe("done");
  });

  it("cancels a running backup when the server closes", async () => {
    const current = await start();
    const run = current.backup!.run();

    await current.close();
    app = undefined;

    expect(["cancelled", "done"]).toContain(await run);
    expect(fs.existsSync(backupDir) ? fs.readdirSync(backupDir).filter((name) => name.endsWith(".tmp")) : []).toEqual([]);
  });

  it("writes nothing when BACKUP_DIR is empty", async () => {
    const current = await start({ BACKUP_DIR: "" });
    await current.ready();
    await tick();

    expect(current.backup).toBeNull();
    expect(fs.readdirSync(root)).toEqual([]);
  });
});
