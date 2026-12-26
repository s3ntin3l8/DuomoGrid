import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings, settings } from "../../src/db/schema.js";

const bearer = { authorization: "Bearer test-token" };
const work = { name: "Work", latitude: 48.3654, longitude: 10.8855 };

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;

beforeEach(async () => {
  process.env.INGEST_TOKEN = "test-token";
  app = await buildApp();
  app.db.delete(listings).run();
  app.db.delete(settings).where(eq(settings.key, "places")).run();
});

afterEach(async () => {
  await app.close();
  delete process.env.INGEST_TOKEN;
});

const put = (places: unknown) => app.inject({ method: "PUT", url: "/places", headers: bearer, payload: { places } });
const read = async () => (await app.inject({ method: "GET", url: "/places", headers: bearer })).json().places;

describe("/places", () => {
  it("answers 401 without the token", async () => {
    for (const method of ["GET", "PUT"] as const) {
      expect((await app.inject({ method, url: "/places" })).statusCode).toBe(401);
      expect((await app.inject({ method, url: "/places", headers: { authorization: "Bearer nope" } })).statusCode).toBe(401);
    }
  });

  it("answers 503 without INGEST_TOKEN", async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
    app = await buildApp();
    expect((await app.inject({ method: "GET", url: "/places", headers: bearer })).statusCode).toBe(503);
    expect((await put([work])).statusCode).toBe(503);
  });

  it("saves the whole list and keeps ids", async () => {
    const saved = (await put([work])).json().places;
    expect(saved).toEqual([{ id: expect.any(String), ...work }]);
    await put([{ ...saved[0], name: "Office" }, { ...work, name: "Gym" }]);
    expect((await read()).map((place: { name: string }) => place.name)).toEqual(["Office", "Gym"]);
    expect((await read())[0].id).toBe(saved[0].id);
    await put([]);
    expect(await read()).toEqual([]);
  });

  it("refuses a list over the limits or with an invalid point, and keeps the stored one", async () => {
    await put([work]);
    const before = await read();
    const refused = [
      Array.from({ length: 9 }, () => work),
      [{ ...work, name: "" }],
      [{ ...work, name: "x".repeat(41) }],
      [{ ...work, latitude: 91 }],
      [{ ...work, longitude: null }],
      [{ ...work, latitude: 0, longitude: 0 }],
      [{ name: "No point" }],
      [{ ...work, id: "same" }, { ...work, id: "same" }],
      [{ ...work, id: 7 }],
      "nonsense",
    ];
    for (const places of refused) expect((await put(places)).statusCode).toBe(400);
    expect((await app.inject({ method: "PUT", url: "/places", headers: bearer })).statusCode).toBe(400);
    expect(await read()).toEqual(before);
    expect((await put(Array.from({ length: 8 }, () => ({ ...work, name: "x".repeat(40) })))).statusCode).toBe(200);
  });

  it("reads a broken stored value as no places", async () => {
    app.db.insert(settings).values({ key: "places", value: "{not json" }).run();
    expect(await read()).toEqual([]);
    app.db.update(settings).set({ value: JSON.stringify([{ id: "a", ...work }, { id: "b", name: "Broken" }]) }).where(eq(settings.key, "places")).run();
    expect(await read()).toEqual([{ id: "a", ...work }]);
  });

  it("gives each listing its distances, and null without a point", async () => {
    const [{ id }] = (await put([work])).json().places;
    const save = async (externalId: string, extra: Record<string, unknown>) =>
      (
        await app.inject({
          method: "POST",
          url: "/listings",
          headers: bearer,
          payload: { source: "manual", sourceUrl: `https://example.test/${externalId}`, externalId, title: externalId, listingKind: "sale", priceEur: 100000, ...extra },
        })
      ).json();
    const placed = await save("placed", { latitude: 48.1374, longitude: 11.5755 });
    const unplaced = await save("unplaced", {});
    expect(placed.placeDistances).toEqual([{ placeId: id, meters: expect.any(Number) }]);
    expect(Math.abs(placed.placeDistances[0].meters - 57_000)).toBeLessThan(1000);
    expect(unplaced.placeDistances).toBeNull();
    const list = (await app.inject({ method: "GET", url: "/listings", headers: bearer })).json();
    expect(list.map((row: { placeDistances: unknown }) => row.placeDistances)).toEqual(expect.arrayContaining([placed.placeDistances, null]));
    const detail = (await app.inject({ method: "GET", url: `/listings/${unplaced.id}`, headers: bearer })).json();
    expect(detail.placeDistances).toBeNull();
  });
});
