import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";

const headers = { authorization: "Bearer test-token" };

describe("a listing added by hand", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
  });

  afterEach(async () => {
    for (const row of await list()) await app.inject({ method: "DELETE", url: `/listings/${row.id}`, headers });
    await app.close();
  });

  const body = (externalId: string, over: object = {}) => ({
    source: "manual", externalId, sourceUrl: "", offer: "buy", propertyType: "apartment",
    title: "Private sale", priceEur: 300000, city: "Frankfurt", ...over,
  });
  const save = (payload: object) => app.inject({ method: "POST", url: "/listings", headers, payload });
  const list = async () => (await app.inject({ method: "GET", url: "/listings", headers })).json();

  it("is created from offer, type, title, price and town, with its analysis", async () => {
    const response = await save(body("one"));
    expect(response.statusCode).toBe(201);
    const [row] = await list();
    expect(row.listing).toMatchObject({ source: "manual", sourceUrl: "", title: "Private sale", city: "Frankfurt", priceEur: 300000 });
    expect(row.analysis.subscores.length).toBeGreaterThan(0);
  });

  it("is a second row with another id, and the first one with the same id", async () => {
    const first = (await save(body("one"))).json().id;
    const second = (await save(body("two"))).json().id;
    expect(second).not.toBe(first);
    const again = await save(body("one", { title: "Renamed" }));
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ id: first, created: false });
    expect(await list()).toHaveLength(2);
  });

  it("is never merged by its link, with another one or with a portal's listing", async () => {
    const sourceUrl = "https://www.immobilienscout24.de/expose/77";
    await save({ source: "immobilienscout24", externalId: "77", sourceUrl, title: "Portal", offer: "buy", priceEur: 400000, city: "Frankfurt" });
    expect((await save(body("one", { sourceUrl }))).statusCode).toBe(201);
    expect((await save(body("two", { sourceUrl }))).statusCode).toBe(201);
    expect(await list()).toHaveLength(3);
  });

  it("keeps a rental's price as the cold rent", async () => {
    await save(body("flat", { offer: "rent", priceEur: 900 }));
    const [row] = await list();
    expect(row.listing).toMatchObject({ offer: "rent", priceEur: 900, coldRentEur: 900 });
    expect(row.analysis.score).toBeNull();
  });
});
