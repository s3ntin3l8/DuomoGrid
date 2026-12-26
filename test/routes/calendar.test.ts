import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { settings } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

async function setup(logStream?: { write(line: string): void }) {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp({ logStream });
  // Every test starts without a feed; the database is shared within the file.
  app.db.delete(settings).run();
  const create = async () => {
    const created = await app.inject({ method: "POST", url: "/events/feed", headers });
    expect(created.statusCode).toBe(201);
    return created.json().path as string;
  };
  const get = (url: string) => app.inject({ method: "GET", url });
  return { app, create, get };
}

describe("calendar feed", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    vi.useRealTimers();
    delete process.env.LOG_LEVEL;
  });

  it("guards the management routes", async () => {
    const { app } = await setup();
    for (const method of ["GET", "POST", "DELETE"] as const) {
      expect((await app.inject({ method, url: "/events/feed" })).statusCode).toBe(401);
    }
    await app.close();
    delete process.env.INGEST_TOKEN;
    const open = await buildApp();
    expect((await open.inject({ method: "POST", url: "/events/feed", headers })).statusCode).toBe(503);
    await open.close();
  });

  it("answers the right secret with the calendar, and stores only its hash", async () => {
    const { app, create, get } = await setup();
    expect((await app.inject({ method: "GET", url: "/events/feed", headers })).json()).toEqual({ enabled: false });
    const path = await create();
    const secret = /^\/calendar\/([\w-]{43})\.ics$/.exec(path)?.[1] ?? "";
    expect(secret).not.toBe("");
    expect(JSON.stringify(app.db.select().from(settings).all())).not.toContain(secret);
    expect((await app.inject({ method: "GET", url: "/events/feed", headers })).json()).toEqual({ enabled: true });

    const feed = await get(path);
    expect(feed.statusCode).toBe(200);
    expect(feed.headers["content-type"]).toContain("text/calendar");
    expect(feed.headers["cache-control"]).toBe("private, no-store");
    expect(feed.body).toContain("BEGIN:VCALENDAR");
    await app.close();
  });

  it("shows events from 30 days back, with the note and the place and no price", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-05-31T10:00:00Z"));
    const { app, create, get } = await setup();
    const listing = {
      source: "immowelt",
      externalId: "cal-1",
      sourceUrl: "https://www.immowelt.de/expose/cal-1",
      title: "Flat with dates",
      priceEur: 317000,
      livingAreaM2: 80,
      city: "Ingolstadt",
      street: "Ludwigstraße 1",
      propertyType: "apartment",
      listingKind: "sale",
    };
    const id = (await app.inject({ method: "POST", url: "/listings", headers, payload: listing })).json().id as string;
    await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { notes: "private remark" } });
    const add = (startsAt: string, note: string) =>
      app.inject({
        method: "POST",
        url: `/listings/${id}/events`,
        headers,
        payload: { kind: "viewing", startsAt, note },
      });
    await add("2030-04-30T10:00:00Z", "too old");
    await add("2030-05-02T10:00:00Z", "recent");
    await add("2030-07-01T10:00:00Z", "ahead");

    const body = (await get(await create())).body.replace(/\r\n /g, "");
    expect(body).toContain("DESCRIPTION:recent");
    expect(body).toContain("DESCRIPTION:ahead");
    expect(body).not.toContain("too old");
    expect(body).toContain("LOCATION:Ludwigstraße 1\\, Ingolstadt");
    expect(body).not.toContain("317000");
    expect(body).not.toContain("private remark");
    await app.close();
  });

  it("is 404 for a wrong, replaced or disabled secret, and for the ingest token", async () => {
    const { app, create, get } = await setup();
    expect((await get("/calendar/anything.ics")).statusCode).toBe(404);
    const first = await create();
    expect((await get("/calendar/wrong.ics")).statusCode).toBe(404);
    expect((await get("/calendar/test-token.ics")).statusCode).toBe(404);

    const second = await create();
    expect((await get(first)).statusCode).toBe(404);
    expect((await get(second)).statusCode).toBe(200);

    expect((await app.inject({ method: "DELETE", url: "/events/feed", headers })).json()).toEqual({ enabled: false });
    expect((await get(second)).statusCode).toBe(404);
    await app.close();
  });

  it("does not accept the feed's secret as a bearer token", async () => {
    const { app, create } = await setup();
    const secret = (await create()).slice("/calendar/".length, -".ics".length);
    const response = await app.inject({ method: "GET", url: "/listings", headers: { authorization: `Bearer ${secret}` } });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("keeps the secret out of the log, also for addresses that match no route", async () => {
    process.env.LOG_LEVEL = "trace";
    const lines: string[] = [];
    const { app, create, get } = await setup({ write: (line) => void lines.push(line) });
    const path = await create();
    const secret = path.slice("/calendar/".length, -".ics".length);
    for (const url of [
      path,
      `${path}?x=1`,
      `${path}/`,
      `/%63alendar/${secret}.ics`,
      `/%2563alendar/${secret}.ics`,
      `/%252563alendar/${secret}.ics`,
      `/%25calendar/${secret}.ics`,
      `/%2525calendar/${secret}.ics`,
      `/%25%25%25%25%2563alendar/${secret}.ics`,
      `/%ca%6cendar/${secret}.ics`,
      `/%%36%33alendar/${secret}.ics`,
      `/%${"25".repeat(20)}63alendar/${secret}.ics`,
      `/Calendar/${secret}.ics`,
      `//calendar/${secret}.ics`,
      `/calendar/${secret}`,
      `/calendar%2F${secret}.ics`,
      `/calendar/${secret}%.ics`,
      `/calendar/${secret}${"x".repeat(200)}.ics`,
    ]) {
      await get(url);
    }
    await app.inject({ method: "POST", url: path });
    const log = lines.join("");
    expect(log).toContain("/calendar/[redacted]");
    expect(log).not.toContain(secret);
    await app.close();
  });
});
