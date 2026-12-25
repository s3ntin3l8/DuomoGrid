import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import type * as CensusRentFile from "../../src/services/census-rent-file.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const table = vi.hoisted(() => ({ missing: false }));
vi.mock("../../src/services/census-rent-file.js", async (importOriginal) => {
  const actual = await importOriginal<typeof CensusRentFile>();
  return { ...actual, censusRentFor: (home: Parameters<typeof actual.censusRentFor>[0]) => (table.missing ? null : actual.censusRentFor(home)) };
});

const headers = { authorization: "Bearer test-token" };
/** Marienplatz in Munich. The homes are invented. */
const point = { latitude: 48.1374, longitude: 11.5755 };

type App = Awaited<ReturnType<typeof buildApp>>;

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  for (const row of app.db.select().from(listings).all()) {
    await app.inject({ method: "DELETE", url: `/listings/${row.id}`, headers });
  }
  table.missing = false;
  return app;
}

async function save(app: App, extra: Record<string, unknown> = {}) {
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
      priceEur: 600000,
      livingAreaM2: 140,
      yearBuilt: null,
      city: "Testhausen",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
      ...extra,
    },
  });
  const id = response.json().id as string;
  // A PATCH answers with the detail and asks no land value service.
  const patch = async (body: object = { notes: "" }) =>
    (await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: body })).json();
  return { patch, rent: async () => (await patch()).valuation.inputs.rentEurPerM2 };
}

describe("census rent", () => {
  clearIngestTokenAfterEach();

  it("loses to the owner's rent, which follows three saved rentals", async () => {
    const app = await setup();
    const { patch, rent } = await save(app, point);
    const census = { value: 16.65, origin: "census2022", caveat: expect.stringContaining("census of 15 May 2022") };
    expect(await rent()).toEqual(census);
    for (const priceEur of [1400, 1540]) await save(app, { listingKind: "rent", priceEur });
    expect(await rent()).toEqual(census);
    await save(app, { listingKind: "rent", priceEur: 2100 });
    expect(await rent()).toEqual({ value: 11, origin: "savedRentals", count: 3 });
    await patch({ valuation: { rentEurPerM2: 13 } });
    expect(await rent()).toEqual({ value: 13, origin: "owner" });
    await app.close();
  });

  it("says when the point is approximate, and stays missing without a point", async () => {
    const app = await setup();
    const approximate = await save(app, { ...point, locationPrecision: "approximate" });
    expect((await approximate.rent()).caveat).toContain("neighbouring square kilometre");
    const nowhere = await save(app);
    expect(await nowhere.rent()).toEqual({ value: null, origin: null });
    expect((await nowhere.patch()).valuation.income.missing).toContain("rentEurPerM2");
    await app.close();
  });

  it("changes the income value only, never score, verdict, flags or max offer", async () => {
    const app = await setup();
    const { patch } = await save(app, point);
    const valuation = { landEurPerM2: 3000, ownershipShare: 0.1, modernisationPoints: 4 };
    await patch({ valuation });
    app.db.update(listings).set({ plotAreaM2: 800, yearBuilt: 1985 }).run();
    const withTable = await patch();
    table.missing = true;
    const without = await patch();
    expect(withTable.valuation.income.value).toBeGreaterThan(0);
    expect(without.valuation.income.value).toBeNull();
    const scored = ({ analysis, maxOffer }: typeof withTable) => ({
      score: analysis.score,
      verdict: analysis.verdict,
      flags: analysis.flags,
      maxOffer,
    });
    expect(scored(withTable)).toEqual(scored(without));
    expect(scored(withTable).score).toEqual(expect.any(Number));
    await app.close();
  });
});
