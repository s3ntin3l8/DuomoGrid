import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings, observations } from "../../src/db/schema.js";
import { LISTING_CHANGES_SCHEMA } from "../../src/mcp/listing-changes.js";

const headers = { authorization: "Bearer test-token" };

describe("update_listing changes what PATCH changes", () => {
  let app: FastifyInstance;
  let next = 0;

  beforeAll(async () => {
    process.env.INGEST_TOKEN = "test-token";
    process.env.FLOOD_LOOKUP = "off";
    process.env.HERITAGE_LOOKUP = "off";
    // Reading a listing with a point asks outside services; none is reached from here.
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllGlobals();
    delete process.env.INGEST_TOKEN;
    delete process.env.FLOOD_LOOKUP;
    delete process.env.HERITAGE_LOOKUP;
  });

  async function create(extra: object = {}): Promise<string> {
    const externalId = `changes-${++next}`;
    const response = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: {
        source: "manual",
        sourceUrl: `https://example.test/changes/${externalId}`,
        externalId,
        title: "Home",
        offer: "buy",
        priceEur: 500000,
        livingAreaM2: 100,
        city: "Darmstadt",
        postalCode: "64283",
        state: "HE",
        propertyType: "apartment",
        ...extra,
      },
    });
    return response.json().id as string;
  }

  const read = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  const row = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];

  async function update(id: string, changes: object): Promise<{ isError: boolean; result: { error?: string } }> {
    const response = await app.inject({
      method: "POST",
      url: "/mcp",
      headers,
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_listing", arguments: { id, ...changes } } },
    });
    const { content, isError } = response.json().result;
    return { isError, result: JSON.parse(content[0].text) };
  }

  it("sets and clears the point", async () => {
    const id = await create();
    expect((await update(id, { latitude: 49.87, longitude: 8.65 })).isError).toBe(false);
    expect((await read(id)).listing).toMatchObject({ latitude: 49.87, longitude: 8.65, locationPrecision: "exact" });
    expect((await update(id, { clearPoint: true })).isError).toBe(false);
    expect((await read(id)).listing).toMatchObject({ latitude: null, longitude: null, locationPrecision: null });
  });

  it("sets and clears the planned living area of a plot", async () => {
    const id = await create({ propertyType: "land", livingAreaM2: null, plotAreaM2: 500 });
    await update(id, { plannedLivingAreaM2: 140 });
    expect((await read(id)).plannedLivingAreaM2).toBe(140);
    await update(id, { plannedLivingAreaM2: null });
    expect((await read(id)).plannedLivingAreaM2).toBeNull();
  });

  it("replaces and empties the units of a multi-family house", async () => {
    const id = await create({ propertyType: "multi" });
    const unit = { label: "EG", areaM2: 80, coldRentEur: 700, vacant: false };
    await update(id, { units: [unit] });
    expect((await read(id)).units).toEqual([{ ...unit, origin: "user" }]);
    await update(id, { units: [] });
    expect((await read(id)).units).toEqual([]);
  });

  it("sets and removes the offline mark", async () => {
    const id = await create();
    await update(id, { offline: true });
    expect((await read(id)).offlineSince).toEqual(expect.any(String));
    await update(id, { offline: false });
    expect((await read(id)).offlineSince).toBeNull();
  });

  it("sets and clears whether the condo fee includes heating", async () => {
    const id = await create({ condoFeeEur: 300 });
    expect((await update(id, { heatingInCondoFee: true })).isError).toBe(false);
    expect((await read(id)).heatingInCondoFee).toBe(true);
    expect((await update(id, { heatingInCondoFee: null })).isError).toBe(false);
    expect((await read(id)).heatingInCondoFee).toBeNull();
  });

  it("records a changed price and clears a fact with null", async () => {
    const id = await create({ yearBuilt: 1990 });
    await update(id, { priceEur: 480000, yearBuilt: null });
    const detail = await read(id);
    expect(detail.listing).toMatchObject({ priceEur: 480000, yearBuilt: null });
    const seen = app.db.select().from(observations).where(eq(observations.listingId, id)).all();
    expect(seen.map((item) => item.priceEur).sort()).toEqual([480000, 500000]);
    expect(seen.find((item) => item.priceEur === 480000)?.rawJson).toBe('{"source":"mcp_update","priceEur":480000}');
  });

  it("empties the land value, flood and heritage answers when the point moves", async () => {
    const id = await create();
    await update(id, { latitude: 49.87, longitude: 8.65 });
    const answers = {
      brwStatus: "published",
      brwZone: "1",
      brwEurPerM2: 900,
      brwStichtag: "2026-01-01",
      brwSource: "test",
      floodStatus: "none",
      floodLikelihood: "medium",
      floodCheckedAt: "2026-01-01T00:00:00.000Z",
      heritageJson: "[]",
      heritageCheckedAt: "2026-01-01T00:00:00.000Z",
    } as const;
    app.db.update(listings).set(answers).where(eq(listings.id, id)).run();
    await update(id, { latitude: 49.88, longitude: 8.66 });
    const empty = Object.fromEntries(Object.keys(answers).map((key) => [key, null]));
    expect(row(id)).toMatchObject(empty);
  });

  it("refuses an unknown key by name and writes nothing", async () => {
    const id = await create();
    const before = row(id);
    const answer = await update(id, { notes: "not written", warmRentEur: 900 });
    expect(answer.isError).toBe(true);
    expect(answer.result.error).toContain('"warmRentEur"');
    expect(row(id)).toEqual(before);
  });

  it.each([
    ["living area", {}, { livingAreaM2: -1 }],
    ["city", {}, { city: 5 }],
    ["property type", {}, { propertyType: null }],
    ["year built", {}, { yearBuilt: 1500 }],
    ["offer", {}, { offerEur: 1.5 }],
    ["counter without the answer", {}, { counterEur: 1000 }],
    ["renovation budget", {}, { renovationEur: -1 }],
    ["heating without a condo fee", {}, { heatingInCondoFee: true }],
    ["planned area of a flat", {}, { plannedLivingAreaM2: 120 }],
    ["units of a flat", {}, { units: [] }],
    ["unit without a label", { propertyType: "multi" }, { units: [{ vacant: true }] }],
    ["valuation field", {}, { valuation: { storeys: 3 } }],
    ["rent index", {}, { valuation: { rentIndex: { id: "none", options: [] } } }],
    ["offline", {}, { offline: "yes" }],
    ["point and clearPoint", {}, { latitude: 49, longitude: 8, clearPoint: true }],
    ["half a point", {}, { latitude: 49 }],
  ])("route and tool refuse a wrong %s with the same sentence", async (_name, listing, body) => {
    const id = await create(listing);
    const before = row(id);
    const patched = await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: body });
    expect(patched.statusCode).toBe(400);
    const answer = await update(id, body);
    expect(answer.isError).toBe(true);
    expect(answer.result.error).toBe(patched.json().error);
    expect(row(id)).toEqual(before);
  });

  it("publishes the changes schema without the id", async () => {
    const response = await app.inject({ method: "POST", url: "/mcp", headers, payload: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
    const tool = (response.json().result.tools as { name: string; inputSchema: { properties: object } }[]).find(
      (item) => item.name === "update_listing",
    );
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(["id", ...Object.keys(LISTING_CHANGES_SCHEMA.properties)]);
    expect(LISTING_CHANGES_SCHEMA.properties).not.toHaveProperty("id");
  });

  it("marks a listing won with the agreed figures, and lists it by that status", async () => {
    const id = await create();
    const changes = { status: "won", agreedPriceEur: 480000, agreedOn: "2030-03-05" };
    expect((await update(id, changes)).isError).toBe(false);
    expect(row(id)).toMatchObject(changes);
    const listed = await app.inject({
      method: "POST",
      url: "/mcp",
      headers,
      payload: { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_listings", arguments: { status: "won" } } },
    });
    expect(JSON.stringify(listed.json())).toContain(id);
    expect((await update(id, { agreedPriceEur: null, agreedOn: null })).isError).toBe(false);
    expect(row(id)).toMatchObject({ status: "won", agreedPriceEur: null, agreedOn: null });
  });
});
