import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };
const FIRST = "2030-03-01T09:00:00.000Z";
const LATER = "2030-04-15T09:00:00.000Z";

function body(key: string = crypto.randomUUID()) {
  return {
    source: "immowelt",
    externalId: key,
    sourceUrl: `https://www.immowelt.de/expose/${key}`,
    title: "Flat that may go",
    priceEur: 300000,
    livingAreaM2: 80,
    city: "Ingolstadt",
    propertyType: "apartment",
    listingKind: "sale",
  };
}

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  vi.stubEnv("DEMO_NOW", FIRST);
  const app = await buildApp();
  const payload = body();
  const save = (extra: object = {}, query = "") =>
    app.inject({ method: "POST", url: `/listings${query}`, headers, payload: { ...payload, ...extra } });
  const id = (await save()).json().id as string;
  const identity = { source: payload.source, externalId: payload.externalId, sourceUrl: payload.sourceUrl };
  const report = (report: object = identity) => app.inject({ method: "POST", url: "/listings/offline", headers, payload: report });
  const patch = (changes: object) => app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: changes });
  const read = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  return { app, id, payload, identity, save, report, patch, read };
}

describe("a listing that left the portal", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is dated by the first report only", async () => {
    const { app, report, read } = await setup();
    expect((await read()).offlineSince).toBeNull();

    const first = await report();
    expect(first.statusCode).toBe(204);
    expect(first.body).toBe("");
    expect((await read()).offlineSince).toBe(FIRST);

    vi.stubEnv("DEMO_NOW", LATER);
    expect((await report()).statusCode).toBe(204);
    expect((await read()).offlineSince).toBe(FIRST);
    await app.close();
  });

  it("is found by its address when the report has no id", async () => {
    const { app, identity, report, read } = await setup();
    expect((await report({ ...identity, externalId: null })).statusCode).toBe(204);
    expect((await read()).offlineSince).toBe(FIRST);
    await app.close();
  });

  it("stores nothing for an unknown listing", async () => {
    const { app, report, read } = await setup();
    const other = body();
    expect((await report({ source: other.source, externalId: other.externalId, sourceUrl: other.sourceUrl })).statusCode).toBe(204);
    expect(app.db.select().from(listings).all().filter((row) => row.externalId === other.externalId)).toEqual([]);
    expect((await read()).offlineSince).toBeNull();
    await app.close();
  });

  it("refuses a report that names no listing", async () => {
    const { app, report } = await setup();
    for (const bad of [{}, { source: "immowelt", externalId: null }, { source: "immowelt", externalId: "", sourceUrl: "short" }, []]) {
      expect((await report(bad)).statusCode, JSON.stringify(bad)).toBe(400);
    }
    expect((await app.inject({ method: "POST", url: "/listings/offline", headers })).statusCode).toBe(400);
    await app.close();
  });

  it("is behind the ingest guard", async () => {
    const { app, identity, read } = await setup();
    const url = "/listings/offline";
    expect((await app.inject({ method: "POST", url, payload: identity })).statusCode).toBe(401);
    const wrong = { authorization: "Bearer nope" };
    expect((await app.inject({ method: "POST", url, headers: wrong, payload: identity })).statusCode).toBe(401);
    expect((await read()).offlineSince).toBeNull();

    app.config.INGEST_TOKEN = "";
    expect((await app.inject({ method: "POST", url, headers, payload: identity })).statusCode).toBe(503);
    await app.close();
  });

  it("is set and cleared by hand", async () => {
    const { app, patch } = await setup();
    expect((await patch({ offline: true })).json().offlineSince).toBe(FIRST);
    vi.stubEnv("DEMO_NOW", LATER);
    expect((await patch({ offline: true })).json().offlineSince).toBe(FIRST);
    expect((await patch({ notes: "Gone?" })).json().offlineSince).toBe(FIRST);
    expect((await patch({ offline: false })).json().offlineSince).toBeNull();
    expect((await patch({ offline: true })).json().offlineSince).toBe(LATER);
    for (const offline of [null, "false", 0]) {
      expect((await patch({ offline })).statusCode, JSON.stringify(offline)).toBe(400);
    }
    expect((await patch({})).json().offlineSince).toBe(LATER);
    await app.close();
  });

  it.each([
    ["a save", {}, ""],
    ["a save with a new price", { priceEur: 280000 }, ""],
    ["a price check with nothing new", {}, "?updateOnly=1"],
    ["a price check with a new price", { priceEur: 280000 }, "?updateOnly=1"],
  ])("is back after %s", async (_name, extra, query) => {
    const { app, save, report, read } = await setup();
    await report();
    const saved = await save(extra, query);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().offlineSince).toBeNull();
    expect((await read()).offlineSince).toBeNull();
    await app.close();
  });

  it("stays gone after a refused save", async () => {
    const { app, save, report, read } = await setup();
    await report();
    expect((await save({ priceEur: null })).statusCode).toBe(422);
    expect((await save({ priceEur: null, livingAreaM2: null })).statusCode).toBe(422);
    expect((await read()).offlineSince).toBe(FIRST);
    await app.close();
  });

  it("stays in the list and in the cohort medians", async () => {
    const { app, id, report } = await setup();
    const other = { ...body(), priceEur: 400000, city: "Offlinestadt" };
    const subject = { ...body(), city: "Offlinestadt" };
    const post = (value: object) => app.inject({ method: "POST", url: "/listings", headers, payload: value });
    const otherId = (await post(other)).json().id as string;
    const subjectId = (await post(subject)).json().id as string;
    const list = async () => (await app.inject({ method: "GET", url: "/listings", headers })).json() as { id: string }[];
    const before = (await list()).find((row) => row.id === subjectId) as unknown as { cohort: unknown };

    await report({ source: other.source, externalId: other.externalId, sourceUrl: other.sourceUrl });

    const after = await list();
    expect(after.map((row) => row.id)).toEqual(expect.arrayContaining([id, otherId, subjectId]));
    expect(after.find((row) => row.id === otherId)).toMatchObject({ offlineSince: FIRST });
    expect(after.find((row) => row.id === subjectId)).toMatchObject({ offlineSince: null, cohort: before.cohort });
    // Both homes are in the sample, the one that left the portal too.
    expect(before.cohort).toMatchObject({ count: 2, medianEurPerM2: 4375 });
    await app.close();
  });
});

describe("the offline_since migration", () => {
  it("leaves stored listings without a date", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-migrate-"));
    const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
    const added = journal.entries.findIndex((entry) =>
      fs.readFileSync(`drizzle/${entry.tag}.sql`, "utf8").includes("`offline_since`"),
    );
    expect(added).toBeGreaterThan(0);
    // The migrations as they were before the column.
    const earlier = path.join(dir, "drizzle");
    fs.cpSync("drizzle", earlier, { recursive: true });
    fs.writeFileSync(
      path.join(earlier, "meta", "_journal.json"),
      JSON.stringify({ ...journal, entries: journal.entries.slice(0, added) }),
    );

    const sqlite = new Database(path.join(dir, "old.db"));
    const db = drizzle(sqlite);
    migrate(db, { migrationsFolder: earlier });
    sqlite
      .prepare(
        "insert into listings (id, source, source_url, offer, title, property_type, created_at, updated_at) values ('old', 'manual', '', 'buy', 'Old', 'apartment', ?, ?)",
      )
      .run(FIRST, FIRST);
    migrate(db, { migrationsFolder: "drizzle" });

    expect(db.select().from(listings).all()).toMatchObject([{ id: "old", offlineSince: null }]);
    sqlite.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
