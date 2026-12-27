import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  const key = crypto.randomUUID();
  const plot = {
    source: "baupilot",
    externalId: key,
    sourceUrl: `https://www.baupilot.com/a/b/${key}`,
    title: "Plot with a deadline",
    offer: "buy",
    propertyType: "land",
    priceEur: 100000,
    plotAreaM2: 500,
    city: "Gersthofen",
  };
  const save = (extra: object = {}) => app.inject({ method: "POST", url: "/listings", headers, payload: { ...plot, ...extra } });
  const upcoming = async (id: string) => {
    const response = await app.inject({ method: "GET", url: "/events?from=2030-01-01T00:00:00Z", headers });
    return (response.json() as { listingId: string }[]).filter((event) => event.listingId === id);
  };
  const detail = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  return { app, save, upcoming, detail };
}

describe("a plot's application deadline", () => {
  clearIngestTokenAfterEach();
  afterEach(() => vi.useRealTimers());

  it("is one read-only upcoming entry that a later save moves", async () => {
    const { app, save, upcoming, detail } = await setup();
    const id = (await save({ applicationDeadline: "2030-02-15", buildingObligation: "Within 5 years." })).json().id as string;
    expect(await upcoming(id)).toMatchObject([{ kind: "deadline", origin: "portal", allDay: true, startsAt: "2030-02-15" }]);

    await save({ applicationDeadline: "2030-03-20" });
    const [moved, ...more] = await upcoming(id);
    expect(moved).toMatchObject({ startsAt: "2030-03-20" });
    expect(more).toEqual([]);
    expect(await detail(id)).toMatchObject({
      nextEvent: { origin: "portal", startsAt: "2030-03-20" },
      events: [{ origin: "portal" }],
      eventCount: 0,
      listing: { applicationDeadline: "2030-03-20", buildingObligation: "Within 5 years." },
    });

    // The entry is not stored, so it cannot be removed.
    const portalId = (await detail(id)).events[0].id as string;
    const removed = await app.inject({ method: "DELETE", url: `/listings/${id}/events/${portalId}`, headers });
    expect(removed.statusCode).toBe(404);
    await app.close();
  });

  it("stays when a save lacks the keys and goes when it carries null", async () => {
    const { app, save, upcoming, detail } = await setup();
    const id = (await save({ applicationDeadline: "2030-02-15", buildingObligation: "Within 5 years." })).json().id as string;
    await save();
    await save({ buildingObligation: "ja" });
    expect((await detail(id)).listing).toMatchObject({ applicationDeadline: "2030-02-15", buildingObligation: "Within 5 years." });
    await save({ applicationDeadline: null, buildingObligation: null });
    expect((await detail(id)).listing).toMatchObject({ applicationDeadline: null, buildingObligation: null });
    expect(await upcoming(id)).toEqual([]);
    await app.close();
  });

  it("orders among the household's entries, which keep their origin", async () => {
    const { app, save, detail, upcoming } = await setup();
    const id = (await save({ applicationDeadline: "2030-02-15" })).json().id as string;
    const added = await app.inject({
      method: "POST",
      url: `/listings/${id}/events`,
      headers,
      payload: { kind: "viewing", allDay: true, startsAt: "2030-01-10" },
    });
    expect(added.json().origin).toBe("user");
    expect((await upcoming(id)).map((event) => (event as unknown as { origin: string }).origin)).toEqual(["user", "portal"]);
    expect(await detail(id)).toMatchObject({ nextEvent: { origin: "user" }, eventCount: 1 });
    await app.close();
  });

  it("leaves a listing without either field as before", async () => {
    const { app, save, upcoming, detail } = await setup();
    const id = (await save()).json().id as string;
    expect(await upcoming(id)).toEqual([]);
    expect(await detail(id)).toMatchObject({ events: [], nextEvent: null, eventCount: 0 });
    await app.close();
  });
});
