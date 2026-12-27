import { desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings, observations } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };

describe("correcting the condo fee, commission, heating and address", () => {
  let app: FastifyInstance;
  let next = 0;

  beforeAll(async () => {
    process.env.INGEST_TOKEN = "test-token";
    process.env.FLOOD_LOOKUP = "off";
    process.env.HERITAGE_LOOKUP = "off";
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
    const externalId = `corrections-${++next}`;
    const response = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: {
        source: "manual",
        sourceUrl: `https://example.test/corrections/${externalId}`,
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

  const patch = (id: string, payload: object) => app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload });
  const row = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];

  const cases: { field: keyof typeof listings.$inferSelect; set: unknown; stored?: unknown; refused: unknown[] }[] = [
    { field: "condoFeeEur", set: 320.5, refused: [0, -1, "320"] },
    { field: "commissionPercent", set: 3.57, refused: [-1, 10.1, "3"] },
    { field: "energySource", set: "heizöl", stored: "Öl", refused: [5, true] },
    { field: "heatingSystem", set: "  Fußbodenheizung ", stored: "Fußbodenheizung", refused: [5, "x".repeat(81)] },
    { field: "energyKwh", set: 1000, refused: [0, 1000.5, "90"] },
    { field: "yearRefurbished", set: 2015, refused: [1599, 2101, 2000.5, "2015"] },
    { field: "street", set: " Testweg 1 ", stored: "Testweg 1", refused: [1, "x".repeat(121)] },
    { field: "postalCode", set: "80331", refused: ["8033", "803311", "8033a", 80331] },
  ];

  it.each(cases)("sets, clears and refuses $field", async ({ field, set, stored, refused }) => {
    const id = await create();
    expect((await patch(id, { [field]: set })).statusCode).toBe(200);
    expect(row(id)[field]).toBe(stored ?? set);
    for (const value of refused) {
      const response = await patch(id, { [field]: value });
      expect(response.statusCode, JSON.stringify(value)).toBe(400);
      expect(response.json().error).toMatch(/\.$/);
    }
    expect(row(id)[field]).toBe(stored ?? set);
    for (const empty of [null, ""]) {
      await patch(id, { [field]: set });
      expect((await patch(id, { [field]: empty })).statusCode).toBe(200);
      expect(row(id)[field]).toBeNull();
    }
  });

  it("refuses the condo fee and the commission on a rental", async () => {
    const id = await create({ offer: "rent", coldRentEur: 900, priceEur: 900 });
    for (const body of [{ condoFeeEur: 200 }, { commissionPercent: 0 }]) {
      const response = await patch(id, body);
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toContain("rental");
    }
  });

  it("feeds the analysis with the condo fee and a commission of 0", async () => {
    const id = await create({ commissionPercent: 3.57, commissionText: "3,57 % Käuferprovision" });
    const { analysis, listing } = (await patch(id, { condoFeeEur: 280, commissionPercent: 0 })).json();
    expect(analysis).toMatchObject({ monthlyCondoFee: 280, commissionEur: 0, commissionAssumed: false });
    expect(listing.commissionText).toBeNull();
  });

  it("keeps the map point when the address changes, and records the new condo fee with a new price", async () => {
    const id = await create({ latitude: 49.87, longitude: 8.65 });
    expect((await patch(id, { street: "Anderer Weg 2", postalCode: "80331", condoFeeEur: 250, priceEur: 490000 })).statusCode).toBe(200);
    expect(row(id)).toMatchObject({ latitude: 49.87, longitude: 8.65, locationPrecision: "exact" });
    const [newest] = app.db.select().from(observations).where(eq(observations.listingId, id)).orderBy(desc(observations.seenAt)).all();
    expect(newest.condoFeeEur).toBe(250);
  });

  it("sets the condo fee and the fuel through update_listing", async () => {
    const id = await create();
    const response = await app.inject({
      method: "POST",
      url: "/mcp",
      headers,
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_listing", arguments: { id, condoFeeEur: 310, energySource: "Gas" } } },
    });
    expect(response.json().result.isError).toBeFalsy();
    expect(row(id)).toMatchObject({ condoFeeEur: 310, energySource: "Gas" });
  });
});
