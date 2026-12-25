import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listingEvents } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

const listing = {
  source: "immowelt",
  title: "Flat with dates",
  priceEur: 300000,
  livingAreaM2: 80,
  city: "Ingolstadt",
  street: "Ludwigstraße 1",
  propertyType: "apartment",
  listingKind: "sale",
};

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  const key = crypto.randomUUID();
  const payload = { ...listing, externalId: key, sourceUrl: `https://www.immowelt.de/expose/${key}` };
  const created = await app.inject({ method: "POST", url: "/listings", headers, payload });
  const id = created.json().id as string;
  const add = (body: object) => app.inject({ method: "POST", url: `/listings/${id}/events`, headers, payload: body });
  return { app, id, payload, add };
}

const viewing = { kind: "viewing", startsAt: "2030-05-01T16:00:00+02:00", durationMinutes: 30, title: "First visit" };

describe("listing events", () => {
  clearIngestTokenAfterEach();
  afterEach(() => vi.useRealTimers());

  it("creates, changes and deletes, without touching the status", async () => {
    const { app, id, add } = await setup();
    const created = await add(viewing);
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      listingId: id,
      kind: "viewing",
      title: "First visit",
      startsAt: "2030-05-01T14:00:00.000Z",
      allDay: false,
      durationMinutes: 30,
      note: "",
    });
    const eventId = created.json().id as string;

    const detail = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    expect(detail.status).toBe("open");
    expect(detail.events.map((item: { id: string }) => item.id)).toEqual([eventId]);
    expect(detail.nextEvent.id).toBe(eventId);
    const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json() as { id: string }[];
    expect(rows.find((row) => row.id === id)).toMatchObject({ events: null, eventCount: 1, nextEvent: { id: eventId } });

    const url = `/listings/${id}/events/${eventId}`;
    const changed = await app.inject({ method: "PATCH", url, headers, payload: { note: "Bring the plan", kind: "other" } });
    expect(changed.statusCode).toBe(200);
    expect(changed.json()).toMatchObject({ note: "Bring the plan", kind: "other", title: "First visit", durationMinutes: 30 });
    const dayLong = await app.inject({ method: "PATCH", url, headers, payload: { allDay: true, startsAt: "2030-05-02" } });
    expect(dayLong.json()).toMatchObject({ allDay: true, startsAt: "2030-05-02", durationMinutes: null });
    const stored = app.db.select().from(listingEvents).where(eq(listingEvents.id, eventId)).all()[0];
    expect(stored).toMatchObject({ allDay: true, startsAt: "2030-05-02", note: "Bring the plan" });

    const removed = await app.inject({ method: "DELETE", url, headers });
    expect(removed.json()).toEqual({ deleted: true });
    const after = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    expect(after).toMatchObject({ events: [], eventCount: 0, nextEvent: null });
    await app.close();
  });

  it("counts a past event on the list row, where nextEvent is null", async () => {
    const { app, id, add } = await setup();
    const eventId = (await add({ ...viewing, startsAt: "2020-05-01T16:00:00+02:00" })).json().id as string;
    const row = async () => {
      const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json() as { id: string }[];
      return rows.find((item) => item.id === id);
    };

    expect(await row()).toMatchObject({ events: null, eventCount: 1, nextEvent: null });
    await app.inject({ method: "DELETE", url: `/listings/${id}/events/${eventId}`, headers });
    expect(await row()).toMatchObject({ eventCount: 0, nextEvent: null });
    await app.close();
  });

  it("answers 400 for a bad kind, date or duration and stores nothing", async () => {
    const { app, id, add } = await setup();
    const timed = { kind: "viewing", startsAt: "2030-05-01T10:00:00Z" };
    const bad: object[] = [
      { startsAt: timed.startsAt },
      { ...timed, kind: "party" },
      { kind: "viewing" },
      { ...timed, startsAt: "2030-05-01T10:00:00" },
      { ...timed, startsAt: "2030-05-01" },
      { ...timed, startsAt: "2030-02-30T10:00:00Z" },
      { ...timed, allDay: true },
      { ...timed, allDay: true, startsAt: "2030-02-30" },
      { ...timed, allDay: "yes" },
      { ...timed, durationMinutes: 4 },
      { ...timed, durationMinutes: 1441 },
      { ...timed, durationMinutes: 30.5 },
      { ...timed, durationMinutes: "30" },
      { kind: "viewing", allDay: true, startsAt: "2030-05-01", durationMinutes: 30 },
      { ...timed, title: 5 },
      { ...timed, note: 5 },
      [],
    ];
    for (const body of bad) {
      const response = await add(body);
      expect(response.statusCode, JSON.stringify(body)).toBe(400);
      expect(response.json().error).toBeTruthy();
    }
    expect(app.db.select().from(listingEvents).where(eq(listingEvents.listingId, id)).all()).toHaveLength(0);

    for (const duration of [5, 1440, null]) {
      expect((await add({ ...timed, durationMinutes: duration })).statusCode).toBe(201);
    }

    const eventId = (await add(timed)).json().id as string;
    const url = `/listings/${id}/events/${eventId}`;
    for (const body of [{ kind: "party" }, { startsAt: "2030-05-01T10:00:00" }, { allDay: true }, { durationMinutes: 1 }]) {
      const response = await app.inject({ method: "PATCH", url, headers, payload: body });
      expect(response.statusCode, JSON.stringify(body)).toBe(400);
    }
    for (const from of ["yesterday", "2030-05-01", "2030-05-01T10:00:00", ""]) {
      const response = await app.inject({ method: "GET", url: `/events?from=${encodeURIComponent(from)}`, headers });
      expect(response.statusCode, from).toBe(400);
    }
    await app.close();
  });

  it("answers 404 for an unknown listing or event, and for another listing's event", async () => {
    const { app, id, add } = await setup();
    const eventId = (await add(viewing)).json().id as string;
    const missing = await app.inject({ method: "POST", url: "/listings/nope/events", headers, payload: viewing });
    expect(missing.statusCode).toBe(404);
    for (const url of [`/listings/${id}/events/nope`, `/listings/nope/events/${eventId}`]) {
      expect((await app.inject({ method: "PATCH", url, headers, payload: { note: "x" } })).statusCode).toBe(404);
      expect((await app.inject({ method: "DELETE", url, headers })).statusCode).toBe(404);
    }
    await app.close();
  });

  const routes = [
    ["POST", "/listings/x/events"],
    ["PATCH", "/listings/x/events/y"],
    ["DELETE", "/listings/x/events/y"],
    ["GET", "/events"],
  ] as const;

  it("answers 401 without the token and 503 when none is configured", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    for (const [method, url] of routes) {
      expect((await app.inject({ method, url })).statusCode, url).toBe(401);
      const wrong = await app.inject({ method, url, headers: { authorization: "Bearer nope" } });
      expect(wrong.statusCode, url).toBe(401);
    }
    await app.close();

    process.env.INGEST_TOKEN = "";
    const closed = await buildApp();
    for (const [method, url] of routes) {
      expect((await closed.inject({ method, url, headers })).statusCode, url).toBe(503);
    }
    await closed.close();
  });

  it("lists from the start of today in Berlin, ascending, with the listing", async () => {
    const { app, id, add } = await setup();
    // 23:30 UTC on 10 May is already 11 May in Berlin.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-05-10T23:30:00Z") });
    await add({ kind: "deadline", allDay: true, startsAt: "2031-05-10", title: "yesterday" });
    await add({ kind: "deadline", allDay: true, startsAt: "2031-05-11", title: "today" });
    await add({ kind: "viewing", startsAt: "2031-05-10T21:59:00Z", title: "late yesterday" });
    await add({ kind: "viewing", startsAt: "2031-05-10T22:00:00Z", title: "midnight" });
    await add({ kind: "viewing", startsAt: "2031-06-01T10:00:00Z", title: "june" });

    type Row = { listingId: string; title: string; listingTitle: string; city: string; street: string };
    const mine = async (url: string) =>
      ((await app.inject({ method: "GET", url, headers })).json() as Row[]).filter((row) => row.listingId === id);

    const listed = await mine("/events");
    expect(listed.map((row) => row.title)).toEqual(["today", "midnight", "june"]);
    expect(listed[0]).toMatchObject({ listingTitle: "Flat with dates", city: "Ingolstadt", street: "Ludwigstraße 1" });

    const later = await mine(`/events?from=${encodeURIComponent("2031-05-12T00:00:00+02:00")}`);
    expect(later.map((row) => row.title)).toEqual(["june"]);

    // The midnight viewing has passed, the all-day entry has not.
    const detail = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    expect(detail.nextEvent.title).toBe("today");
    await app.close();
  });

  it.each([
    ["2031-03-30T21:59:00Z", "2031-03-30"],
    ["2031-10-26T22:59:00Z", "2031-10-26"],
  ])("keeps an all-day event until Berlin midnight on a clock change day (%s)", async (now, date) => {
    const { app, id, add } = await setup();
    await add({ kind: "deadline", allDay: true, startsAt: date });
    const next = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json().nextEvent;
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
    expect((await next())?.startsAt).toBe(date);
    vi.setSystemTime(new Date(Date.parse(now) + 60_000));
    expect(await next()).toBeNull();
    await app.close();
  });

  it("keeps the events on a re-save and removes them with the listing", async () => {
    const { app, id, payload, add } = await setup();
    const eventId = (await add(viewing)).json().id as string;
    const again = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...payload, priceEur: 290000 } });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ id, events: null, nextEvent: { id: eventId } });

    const removed = await app.inject({ method: "DELETE", url: `/listings/${id}`, headers });
    expect(removed.statusCode).toBe(200);
    expect(app.db.select().from(listingEvents).where(eq(listingEvents.listingId, id)).all()).toHaveLength(0);
    await app.close();
  });
});
