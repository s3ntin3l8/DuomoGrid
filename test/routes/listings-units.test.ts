import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { executeAgentTool } from "../../src/mcp/tools.js";

const headers = { authorization: "Bearer test-token" };

function house(externalId: string, extra: object = {}) {
  return {
    v: 1,
    source: "manual",
    sourceUrl: `https://example.test/units/${externalId}`,
    externalId,
    title: "Multi-family house",
    offer: "buy",
    priceEur: 900000,
    livingAreaM2: 300,
    city: "Frankfurt",
    state: "HE",
    propertyType: "multi",
    coldRentEur: 2500,
    description: { object: "Drei Wohnungen. EG 80 m², Kaltmiete 700 EUR.", furnishing: null, location: null, other: null },
    ...extra,
  };
}

const rented = (label: string, coldRentEur: number | null) => ({ label, areaM2: 80, coldRentEur, vacant: false });
const empty = { label: "DG", areaM2: null, coldRentEur: null, vacant: true };

describe("units of a multi-family house", () => {
  let app: FastifyInstance;
  let next = 0;

  beforeAll(async () => {
    process.env.INGEST_TOKEN = "test-token";
    process.env.AI_PROVIDER = "openai";
    process.env.AI_API_KEY = "demo"; // pragma: allowlist secret
    process.env.AI_MODEL = "test-model";
    app = await buildApp();
  });

  afterAll(async () => {
    delete process.env.AI_PROVIDER;
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
    await app.close();
  });

  const save = async (body: object) => (await app.inject({ method: "POST", url: "/listings", headers, payload: body })).json();
  const create = async (extra: object = {}) => (await save(house(`units-${++next}`, extra))).id as string;
  const read = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  const patch = (id: string, payload: object) => app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload });
  const tool = (name: string, args: Record<string, unknown>) =>
    executeAgentTool({ db: app.db, encryption: app.encryption, envConfig: app.config }, name, args);

  /** The next extraction answers with these units. Returns the stub, to see what was asked. */
  function modelSays(units: unknown) {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ items: [], facts: {}, units }) } }] })),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const extract = async (id: string) => (await app.inject({ method: "POST", url: `/ai/extract/${id}`, headers })).json();

  it.each([
    ["all rented: the sum replaces the figure", [rented("EG", 700), rented("OG", 800.5)], "units", 1501],
    ["one vacant: it adds nothing", [rented("EG", 700), rented("OG", 800), empty], "units", 1500],
    ["one unknown rent: the figure stays", [rented("EG", 700), rented("OG", null), empty], "listing", 2500],
    ["no units: the figure stays", [], "listing", 2500],
    ["all vacant: the rent is 0", [empty, { ...empty, label: "EG" }], "units", 0],
  ])("%s", async (_name, units, source, rent) => {
    const id = await create();
    const response = await patch(id, { units });
    expect(response.statusCode).toBe(200);
    const detail = await read(id);
    expect(detail.coldRentSource).toBe(source);
    expect(detail.analysis.monthlyRentEur).toBe(rent);
    expect(detail.analysisInputs.listing.coldRentEur).toBe(source === "units" && rent === 1501 ? 1500.5 : rent);
    expect(detail.analysis.monthlyAfterRentEur).toBe(rent - detail.analysis.monthlyDebt - detail.analysis.monthlyRunning);
    // The stored figure is never written.
    expect(detail.listing.coldRentEur).toBe(2500);
    expect(detail.units.map((unit: { coldRentEur: number | null }) => unit.coldRentEur)).toEqual(units.map((unit) => unit.coldRentEur));
    const simulated = (await tool("simulate_analysis", { id })).result as { baseline: { monthlyAfterRentEur: number }; simulated: { monthlyAfterRentEur: number } };
    expect(simulated.baseline.monthlyAfterRentEur).toBe(detail.analysis.monthlyAfterRentEur);
    expect(simulated.simulated.monthlyAfterRentEur).toBe(detail.analysis.monthlyAfterRentEur);
  });

  it("keeps a stored listing rent of 0 missing", async () => {
    const id = await create({ coldRentEur: 0 });
    const detail = await read(id);
    expect(detail.analysis.monthlyRentEur).toBeNull();
    expect(detail.analysis.monthlyAfterRentEur).toBeNull();
  });

  it("takes the model's units as text units and leaves unstated figures null", async () => {
    const id = await create();
    const fetchMock = modelSays([
      { label: "EG", areaM2: 80, coldRentEur: 700, vacant: false, origin: "user" },
      { label: "OG", areaM2: 0, coldRentEur: 0, vacant: false },
      { label: "DG", areaM2: null, coldRentEur: 500, vacant: true },
    ]);
    const detail = await extract(id);
    expect(String(fetchMock.mock.calls[0][1]?.body)).toContain("units");
    expect(detail.units).toEqual([
      { label: "EG", areaM2: 80, coldRentEur: 700, vacant: false, origin: "text" },
      { label: "OG", areaM2: null, coldRentEur: null, vacant: false, origin: "text" },
      { ...empty, origin: "text" },
    ]);
    expect(detail.coldRentSource).toBe("listing");
    // Untouched by the user, so the next extraction replaces it.
    modelSays([rented("EG", 750)]);
    await tool("extract_listing_description", { id });
    expect((await read(id)).units).toEqual([{ ...rented("EG", 750), origin: "text" }]);
    // Sending the list back as it is stored is not a correction.
    await patch(id, { units: [rented("EG", 750)] });
    modelSays([rented("EG", 760)]);
    expect((await extract(id)).units).toEqual([{ ...rented("EG", 760), origin: "text" }]);
  });

  it("never overwrites a corrected list or brings a removed unit back", async () => {
    const id = await create();
    modelSays([rented("EG", 700), rented("OG", 800)]);
    await extract(id);

    const corrected = (await patch(id, { units: [rented("EG", 700), rented("OG", 820)] })).json();
    expect(corrected.units.map((unit: { origin: string }) => unit.origin)).toEqual(["text", "user"]);
    modelSays([rented("EG", 1), rented("OG", 1)]);
    expect((await extract(id)).units).toEqual(corrected.units);

    const removed = (await patch(id, { units: [rented("OG", 820)] })).json();
    expect(removed.units).toEqual([corrected.units[1]]);
    modelSays([rented("EG", 700), rented("OG", 800)]);
    expect((await extract(id)).units).toEqual(removed.units);
    await tool("extract_listing_description", { id });
    expect((await read(id)).units).toEqual(removed.units);
  });

  it("writes no units on a listing that stopped being a multi-family house while the model answered", async () => {
    const id = await create();
    modelSays([rented("EG", 700)]);
    await extract(id);
    const stored = () => app.db.select().from(listings).where(eq(listings.id, id)).all()[0].unitsJson;
    const before = stored();

    const answer = { items: [], facts: {}, units: [rented("EG", 999)] };
    vi.stubGlobal("fetch", async () => {
      expect((await patch(id, { propertyType: "house" })).statusCode).toBe(200);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    });
    await extract(id);
    expect(stored()).toBe(before);
  });

  it("counts a removal alone, and an empty list, as a correction", async () => {
    const id = await create();
    modelSays([rented("EG", 700), rented("OG", 800)]);
    await extract(id);
    await patch(id, { units: [rented("EG", 700)] });
    modelSays([rented("EG", 700), rented("OG", 800)]);
    expect((await extract(id)).units).toEqual([{ ...rented("EG", 700), origin: "text" }]);

    const other = await create();
    await patch(other, { units: [] });
    modelSays([rented("EG", 700)]);
    expect((await extract(other)).units).toEqual([]);
  });

  it("extracts units after a save and keeps them on a re-save", async () => {
    await app.inject({
      method: "PUT",
      url: "/ai/settings",
      headers,
      payload: { provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "test-model", autoExtractOnSave: true },
    });
    modelSays([rented("EG", 700)]);
    const body = house("units-auto");
    const { id } = await save(body);
    await vi.waitFor(async () => expect((await read(id)).units).toEqual([{ ...rented("EG", 700), origin: "text" }]));
    await save({ ...body, priceEur: 880000, units: [] });
    await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: { ...body, priceEur: 870000 } });
    expect((await read(id)).units).toEqual([{ ...rented("EG", 700), origin: "text" }]);
  });

  it("refuses bad units and writes nothing", async () => {
    const id = await create();
    const bad: unknown[] = [
      null,
      Array.from({ length: 101 }, () => empty),
      [null],
      [{ ...empty, label: "x".repeat(61) }],
      [{ ...empty, label: 3 }],
      [{ ...rented("EG", 700), vacant: "no" }],
      [{ ...rented("EG", 700), areaM2: 0 }],
      [{ ...rented("EG", 0) }],
      [{ ...rented("EG", -1) }],
      [{ ...rented("EG", 700), vacant: true }],
    ];
    for (const units of bad) expect((await patch(id, { units })).statusCode).toBe(400);
    expect((await read(id)).units).toEqual([]);
  });

  it("leaves every other kind of listing alone", async () => {
    for (const extra of [{ propertyType: "apartment" }, { propertyType: "house" }, { propertyType: "land" }, { offer: "rent", priceEur: 2500 }]) {
      const id = await create(extra);
      expect((await patch(id, { units: [rented("EG", 700)] })).statusCode).toBe(400);
      const fetchMock = modelSays([rented("EG", 700)]);
      const detail = await extract(id);
      expect(String(fetchMock.mock.calls[0][1]?.body)).not.toContain("units");
      expect(detail.units).toBeNull();
      expect(detail.coldRentSource).toBeNull();
      expect(detail.analysisInputs.listing.coldRentEur).toBe(2500);
    }
    const list = (await app.inject({ method: "GET", url: "/listings", headers })).json();
    expect(list.every((row: { units: unknown; coldRentSource: unknown }) => row.units === null && row.coldRentSource === null)).toBe(true);
  });

  it("checks the budget with the owner's share after the units' rents", async () => {
    const put = async (monthlyBudgetEur: number | null) => {
      const current = (await app.inject({ method: "GET", url: "/assumptions", headers })).json().assumptions;
      await app.inject({ method: "PUT", url: "/assumptions", headers, payload: { ...current, monthlyBudgetEur } });
    };
    await put(2000);
    const id = await create({ energyClass: "C" });
    await patch(id, { units: [rented("EG", 1500), rented("OG", 1500), rented("DG", 1500)] });
    const { analysis } = await read(id);
    expect(analysis.monthlyTotal).toBeGreaterThan(2000);
    expect(analysis.monthlyOwnShareEur).toBe(Math.max(0, -analysis.monthlyAfterRentEur));
    expect(analysis.monthlyOwnShareEur).toBeLessThan(2000);
    expect(analysis.flags.map((flag: { code: string }) => flag.code)).not.toContain("over_budget");
    expect(analysis.netYield).toBeGreaterThan(0);
    await put(null);
  });
});
