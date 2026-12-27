import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings, settings } from "../../src/db/schema.js";
import { testhausen } from "../fixtures/rent-index.js";

const headers = { authorization: "Bearer test-token" };

/** Valid on any day the suite runs. */
const index = { ...testhausen, validFrom: "2000-01-01", validUntil: "2199-12-31", spread: { lowPercent: -10, highPercent: 20 } };

describe("a rental's local comparative rent", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
  });

  beforeEach(() => {
    app.db.delete(settings).where(eq(settings.key, "rentIndexes")).run();
  });

  const put = async (value: { id: string }) => {
    const response = await app.inject({ method: "PUT", url: `/rent-indexes/${value.id}`, headers, payload: value });
    expect(response.statusCode).toBe(200);
  };

  async function save(extra: Record<string, unknown> = {}) {
    const key = crypto.randomUUID();
    const response = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: {
        source: "immowelt",
        externalId: key,
        sourceUrl: `https://www.immowelt.de/expose/${key}`,
        title: "Invented flat",
        listingKind: "rent",
        priceEur: 900,
        coldRentEur: 900,
        livingAreaM2: 80,
        yearBuilt: 1995,
        city: "Testhausen",
        state: "HE",
        propertyType: "apartment",
        ...extra,
      },
    });
    return response.json().id as string;
  }

  const detail = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();

  it("gives the low and high of the index's spread, on the detail only", async () => {
    await put(index);
    const id = await save();
    const found = await detail(id);
    const { localRentRange } = found;
    // 9.00 EUR/m² base, plus 10 percent for 1995, then the spread of -10 to +20 percent.
    expect(localRentRange).toEqual({ lowEurPerM2: 8.91, highEurPerM2: 11.88 });
    expect(found.valuation).toBeNull();
    const list = (await app.inject({ method: "GET", url: "/listings", headers })).json();
    expect(list.find((row: { id: string }) => row.id === id).localRentRange).toBeNull();
    const patched = (await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { notes: "x" } })).json();
    expect(patched.localRentRange).toEqual(localRentRange);
  });

  it("changes no score, verdict or flag", async () => {
    const id = await save();
    const before = (await detail(id)).analysis;
    await put(index);
    const after = await detail(id);
    expect(after.localRentRange).not.toBeNull();
    expect(after.analysis).toEqual(before);
    expect(after.analysis.score).toBeNull();
  });

  it.each([
    ["no index", null, {}],
    ["no spread", { ...index, spread: undefined }, {}],
    ["a borrowed index", index, { city: "Anderswo" }],
    ["an expired index", { ...index, validUntil: "2001-12-31" }, {}],
    ["no living area", index, { livingAreaM2: null }],
    ["a rented plot", index, { propertyType: "land" }],
    ["a purchase", index, { listingKind: "sale", priceEur: 300000, coldRentEur: null }],
  ])("is null with %s", async (_name, stored, extra) => {
    if (stored) await put(stored);
    const id = await save(extra);
    // A town without an index of its own borrows one only when it was picked. PATCH takes no pick on a
    // rental, so this is a choice left from the time the listing was saved as a purchase.
    if ("city" in extra) {
      const valuationJson = JSON.stringify({ rentIndex: { id: index.id, options: [] } });
      app.db.update(listings).set({ valuationJson }).where(eq(listings.id, id)).run();
    }
    expect((await detail(id)).localRentRange).toBeNull();
  });
});
