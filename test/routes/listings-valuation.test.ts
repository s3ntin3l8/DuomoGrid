import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { costValue } from "../../src/domain/valuation/cost.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

/** Every figure here is invented. */
const house = {
  landEurPerM2: 400,
  grossFloorAreaM2: 260,
  outdoorWorksEur: 12000,
  kind: "detached",
  storeys: 2,
  cellar: true,
  attic: "converted",
  standardLevel: 3.2,
  modernisationPoints: 6,
  costMarketFactor: 1.1,
  yieldPercent: 2.5,
  rentEurPerM2: 11,
  parkingRentEur: 60,
  comparableEurPerM2: 3600,
  sourceNote: "invented market report, page 1",
};

type App = Awaited<ReturnType<typeof buildApp>>;

async function save(app: App, extra: Record<string, unknown> = {}) {
  const key = crypto.randomUUID();
  const payload = {
    source: "immowelt",
    externalId: key,
    sourceUrl: `https://www.immowelt.de/expose/${key}`,
    title: "Invented house",
    priceEur: 600000,
    livingAreaM2: 140,
    plotAreaM2: 500,
    yearBuilt: 1990,
    rooms: 5,
    city: "Testhausen",
    state: "HE",
    propertyType: "house",
    listingKind: "sale",
    ...extra,
  };
  const response = await app.inject({ method: "POST", url: "/listings", headers, payload });
  const id = response.json().id as string;
  return {
    id,
    payload,
    created: response.json(),
    get: async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json(),
    patch: (body: object) => app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: body }),
    stored: () => app.db.select().from(listings).where(eq(listings.id, id)).all()[0],
  };
}

async function mcp(app: App, name: string, args: object) {
  const response = await app.inject({
    method: "POST",
    url: "/mcp",
    headers,
    payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  return JSON.parse(response.json().result.content[0].text as string);
}

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  // The test database is shared by the file, so each test starts without listings or settings.
  for (const row of app.db.select().from(listings).all()) {
    await app.inject({ method: "DELETE", url: `/listings/${row.id}`, headers });
  }
  await app.inject({ method: "PUT", url: "/assumptions", headers, payload: { constructionCostIndex: 160 } });
  return app;
}

describe("value estimate", () => {
  clearIngestTokenAfterEach();

  it("calculates all three methods for a house with every input", async () => {
    const app = await setup();
    const { patch, get } = await save(app);
    const before = await get();
    const response = await patch({ valuation: house });
    expect(response.statusCode).toBe(200);
    const { valuation, analysis, maxOffer } = response.json();
    const age = new Date().getFullYear() - 1990;
    expect(valuation.cost).toEqual(
      costValue({
        landEurPerM2: 400,
        plotAreaM2: 500,
        ownershipShare: 1,
        grossFloorAreaM2: 260,
        kind: "detached",
        storeys: 2,
        cellar: true,
        attic: "converted",
        level: 3.2,
        constructionCostIndex: 160,
        age,
        modernisationPoints: 6,
        outdoorWorksEur: 12000,
        marketFactor: 1.1,
      }),
    );
    expect(valuation.income.value).toBeGreaterThan(0);
    expect(valuation.comparison).toMatchObject({ basis: "owner", value: 504000 });
    const values = [valuation.cost.value, valuation.income.value, valuation.comparison.value];
    expect(valuation).toMatchObject({ lead: "cost", reason: null, low: Math.min(...values), high: Math.max(...values) });
    expect(valuation.askingVsLeadPercent).toBe(Math.round((600000 / valuation.cost.value - 1) * 1000) / 10);
    expect(valuation.inputs).toMatchObject({
      ownershipShare: { value: 1, origin: "default" },
      age: { value: age, origin: "listing" },
      constructionCostIndex: { value: 160, origin: "assumptions" },
      sourceNote: { value: "invented market report, page 1", origin: "owner" },
    });
    // The estimate changes nothing else.
    expect({ analysis, maxOffer }).toEqual({ analysis: before.analysis, maxOffer: before.maxOffer });
    expect((await mcp(app, "get_listing", { id: before.id })).valuation).toEqual(valuation);
    await app.close();
  });

  it("says what each method lacks and assumes nothing", async () => {
    const app = await setup();
    const { get } = await save(app, { yearBuilt: null });
    const { valuation } = await get();
    expect(valuation).toMatchObject({ lead: null, low: null, high: null, askingVsLeadPercent: null, reason: null });
    expect(valuation.cost.missing).toEqual(
      expect.arrayContaining(["landEurPerM2", "grossFloorAreaM2", "kind", "storeys", "cellar", "attic", "level", "age"]),
    );
    expect(valuation.cost.missing).not.toContain("modernisationPoints");
    expect(valuation.income.missing).toEqual(
      expect.arrayContaining(["rentEurPerM2", "landValueEur", "landValueEurPerM2", "remainingLifeYears"]),
    );
    expect(valuation.comparison.missing).toEqual(["eurPerM2"]);
    await app.close();
  });

  it("names the share an apartment lacks, and needs it of a house with a Hausgeld too", async () => {
    const app = await setup();
    const flat = await save(app, { propertyType: "apartment" });
    await flat.patch({ valuation: { landEurPerM2: 400, rentEurPerM2: 12, modernisationPoints: 4 } });
    let valuation = (await flat.get()).valuation;
    expect(valuation.cost).toBeNull();
    expect(valuation.income).toEqual({ value: null, missing: ["landValueEur", "ownershipShare"] });
    await flat.patch({ valuation: { ownershipShare: 0.1, comparableEurPerM2: 4000 } });
    valuation = (await flat.get()).valuation;
    expect(valuation.income).toMatchObject({ landValueEur: 20000 });
    expect(valuation).toMatchObject({ lead: "comparison", reason: null });

    const terraced = await save(app, { hausgeldEur: 100 });
    await terraced.patch({ valuation: house });
    valuation = (await terraced.get()).valuation;
    expect(valuation.cost).toEqual({ value: null, missing: ["ownershipShare"] });
    expect(valuation.income.missing).toContain("ownershipShare");
    expect(valuation).toMatchObject({ lead: "comparison", reason: "standIn" });
    await app.close();
  });

  it("takes the median of three saved rentals, unless the owner knows the rent", async () => {
    const app = await setup();
    const rent = (priceEur: number) => save(app, { listingKind: "rent", priceEur, livingAreaM2: 140 });
    const { patch, get } = await save(app);
    await rent(1400);
    await rent(1540);
    expect((await get()).valuation.inputs.rentEurPerM2).toEqual({ value: null, origin: null });
    const third = await rent(2100);
    expect((await get()).valuation.inputs.rentEurPerM2).toEqual({ value: 11, origin: "savedRentals", count: 3 });
    await patch({ valuation: { rentEurPerM2: 13 } });
    expect((await get()).valuation.inputs.rentEurPerM2).toEqual({ value: 13, origin: "owner" });
    expect(third.created.valuation).toBeNull();
    await app.close();
  });

  it("prefers the owner's land value to the published one, with a caveat at an approximate point", async () => {
    const app = await setup();
    const { id, patch } = await save(app);
    app.db
      .update(listings)
      .set({
        latitude: 50.1,
        longitude: 8.6,
        locationPrecision: "approximate",
        brwStatus: "published",
        brwZone: "invented zone",
        brwEurPerM2: 350,
        brwSource: "HE-2024",
      })
      .where(eq(listings.id, id))
      .run();
    // A PATCH answers from the cached land value and asks no service.
    const published = (await patch({ notes: "" })).json().valuation.inputs.landEurPerM2;
    expect(published).toMatchObject({ value: 350, origin: "bodenrichtwert", caveat: expect.stringContaining("approximate") });
    const owned = (await patch({ valuation: { landEurPerM2: 500 } })).json().valuation.inputs.landEurPerM2;
    expect(owned).toEqual({ value: 500, origin: "owner" });
    const cleared = (await patch({ valuation: { landEurPerM2: null } })).json().valuation.inputs.landEurPerM2;
    expect(cleared).toEqual(published);
    await app.close();
  });

  it("merges a PATCH key by key and keeps it through a re-save", async () => {
    const app = await setup();
    const { payload, patch, stored } = await save(app);
    await patch({ valuation: { grossFloorAreaM2: 260, homes: 1 } });
    await patch({ valuation: { kind: "end", homes: null } });
    const kept = { grossFloorAreaM2: 260, kind: "end" };
    expect(JSON.parse(stored().valuationJson as string)).toEqual(kept);
    await app.inject({ method: "POST", url: "/listings", headers, payload: { ...payload, priceEur: 590000 } });
    await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: { ...payload, priceEur: 580000 } });
    expect(JSON.parse(stored().valuationJson as string)).toEqual(kept);
    await patch({ valuation: null });
    expect(stored().valuationJson).toBeNull();
    expect((await mcp(app, "update_listing", { id: stored().id, valuation: kept })).valuation.inputs.kind.value).toBe("end");
    expect((await mcp(app, "update_listing", { id: stored().id, valuation: { storeys: 3 } })).error).toContain("storeys");
    await app.close();
  });

  it("answers 400 for an unknown key or an impossible value and stores nothing", async () => {
    const app = await setup();
    const { patch, stored } = await save(app);
    const bad: unknown[] = [
      "house",
      [],
      { colour: "red" },
      { landEurPerM2: 0 },
      { ownershipShare: 1.01 },
      { ownershipShare: 0 },
      { outdoorWorksEur: -1 },
      { kind: "semi" },
      { storeys: 3 },
      { cellar: "yes" },
      { attic: "" },
      { standardLevel: 5.5 },
      { modernisationPoints: 4.5 },
      { modernisationPoints: 21 },
      { costMarketFactor: 0.05 },
      { yieldPercent: 16 },
      { homes: 1.5 },
      { comparableEurPerM2: "4000" },
      { sourceNote: "x".repeat(201) },
    ];
    for (const valuation of bad) {
      const response = await patch({ notes: "must not stick", valuation });
      expect(response.statusCode, JSON.stringify(valuation)).toBe(400);
    }
    expect(stored()).toMatchObject({ valuationJson: null, notes: "" });
    await app.close();
  });

  it("gives no values for a leasehold", async () => {
    const app = await setup();
    const { patch } = await save(app, { leasehold: true });
    const { valuation } = (await patch({ valuation: house })).json();
    expect(valuation).toMatchObject({
      reason: "leasehold",
      cost: null,
      income: null,
      comparison: null,
      lead: null,
      low: null,
      high: null,
      askingVsLeadPercent: null,
    });
    await app.close();
  });

  it("is null for a rental, a plot, the list and a POST, and a rental refuses the figures", async () => {
    const app = await setup();
    const rental = await save(app, { listingKind: "rent", priceEur: 1200 });
    const plot = await save(app, { propertyType: "land" });
    expect([rental.created.valuation, plot.created.valuation]).toEqual([null, null]);
    expect((await rental.get()).valuation).toBeNull();
    expect((await plot.get()).valuation).toBeNull();
    expect((await rental.patch({ valuation: { kind: "end" } })).statusCode).toBe(400);
    expect((await rental.patch({ valuation: null })).statusCode).toBe(400);
    expect((await save(app)).created.valuation).toBeNull();
    const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json() as { valuation: unknown }[];
    expect(rows.map((row) => row.valuation)).toEqual([null, null, null]);
    await app.close();
  });

  it("reads an index outside 50 to 500 as none and keeps the stored one against the MCP tool", async () => {
    const app = await setup();
    const read = async () => (await app.inject({ method: "GET", url: "/assumptions", headers })).json().assumptions;
    await mcp(app, "update_assumptions", { constructionCostIndex: 170 });
    expect(await read()).toMatchObject({ constructionCostIndex: 170, constructionCostIndexProvenance: { source: "user" } });
    expect((await mcp(app, "update_assumptions", { constructionCostIndex: 1700 })).error).toContain("50 to 500");
    expect((await read()).constructionCostIndex).toBe(170);
    await app.inject({ method: "PUT", url: "/assumptions", headers, payload: { constructionCostIndex: 49 } });
    expect(await read()).toMatchObject({ constructionCostIndex: null, constructionCostIndexProvenance: { source: "builtin" } });
    await app.close();
  });
});
