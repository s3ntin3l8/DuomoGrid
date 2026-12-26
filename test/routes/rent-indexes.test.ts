import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings, settings } from "../../src/db/schema.js";
import { testhausen } from "../fixtures/rent-index.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

type App = Awaited<ReturnType<typeof buildApp>>;

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  app.db.delete(settings).where(eq(settings.key, "rentIndexes")).run();
  for (const row of app.db.select().from(listings).all()) {
    await app.inject({ method: "DELETE", url: `/listings/${row.id}`, headers });
  }
  return app;
}

const put = (app: App, index: object & { id: string }) => app.inject({ method: "PUT", url: `/rent-indexes/${index.id}`, headers, payload: index });
const list = async (app: App) => (await app.inject({ method: "GET", url: "/rent-indexes", headers })).json();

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
      title: "Invented house",
      priceEur: 400000,
      livingAreaM2: 95,
      plotAreaM2: 400,
      yearBuilt: 1995,
      city: "Testhausen",
      state: "HE",
      propertyType: "house",
      listingKind: "sale",
      ...extra,
    },
  });
  const id = response.json().id as string;
  const patch = (body: object = { notes: "" }) => app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: body });
  const detail = async () => (await patch()).json();
  return { id, patch, detail };
}

describe("rent index routes", () => {
  clearIngestTokenAfterEach();

  it("needs the token", async () => {
    const app = await setup();
    for (const [method, url] of [["GET", "/rent-indexes"], ["PUT", "/rent-indexes/a"], ["DELETE", "/rent-indexes/a"]] as const) {
      expect((await app.inject({ method, url })).statusCode).toBe(401);
    }
    await app.close();
    delete process.env.INGEST_TOKEN;
    const closed = await buildApp();
    expect((await closed.inject({ method: "GET", url: "/rent-indexes", headers })).statusCode).toBe(503);
    await closed.close();
  });

  it("stores, replaces and deletes, and refuses a broken index with the place", async () => {
    const app = await setup();
    expect((await put(app, testhausen)).statusCode).toBe(200);
    expect((await put(app, { ...testhausen, name: "Renamed" })).statusCode).toBe(200);
    expect(await list(app)).toEqual([{ ...testhausen, name: "Renamed" }]);

    const row = (areaFrom: number, areaTo: number) => ({ areaFrom, areaTo, eurPerM2: 8 });
    const overlap = await put(app, { ...testhausen, base: [row(25, 100), row(90, 160)] });
    expect([overlap.statusCode, overlap.json().error]).toEqual([400, "base[1]: overlaps base[0] for 90 to 100 m²."]);
    const gap = await put(app, { ...testhausen, base: [row(25, 90), row(100, 160)] });
    expect([gap.statusCode, gap.json().error]).toEqual([400, "base: gap: no row covers 90 to 100 m²."]);
    // A refused file changes nothing that was stored.
    expect(await list(app)).toEqual([{ ...testhausen, name: "Renamed" }]);
    const other = await app.inject({ method: "PUT", url: "/rent-indexes/other", headers, payload: testhausen });
    expect(other.statusCode).toBe(400);

    for (let i = 1; i < 20; i++) await put(app, { ...testhausen, id: `copy-${i}` });
    expect((await put(app, { ...testhausen, id: "one-too-many" })).statusCode).toBe(400);
    expect((await put(app, testhausen)).statusCode).toBe(200);

    const remove = () => app.inject({ method: "DELETE", url: `/rent-indexes/${testhausen.id}`, headers });
    expect((await remove()).json()).toEqual({ deleted: true });
    expect((await remove()).statusCode).toBe(404);
    await app.close();
  });

  it("drops a stored entry that no longer parses", async () => {
    const app = await setup();
    app.db.insert(settings).values({ key: "rentIndexes", value: JSON.stringify([{ id: "broken" }, testhausen]) }).run();
    expect(await list(app)).toEqual([testhausen]);
    app.db.update(settings).set({ value: "{" }).where(eq(settings.key, "rentIndexes")).run();
    expect(await list(app)).toEqual([]);
    await app.close();
  });
});

describe("rent index on a listing", () => {
  clearIngestTokenAfterEach();

  const rentOf = (body: { valuation: { inputs: { rentEurPerM2: unknown } } }) => body.valuation.inputs.rentEurPerM2;

  it("puts the owner's rent before the index, and the index before saved rentals", async () => {
    const app = await setup();
    const home = await save(app);
    for (const priceEur of [1100, 1140, 1200]) await save(app, { listingKind: "rent", priceEur });
    expect(rentOf(await home.detail())).toMatchObject({ origin: "savedRentals" });

    await put(app, testhausen);
    const picked = await home.patch({ valuation: { rentIndex: { id: testhausen.id, options: ["good"] } } });
    expect(rentOf(picked.json())).toMatchObject({ value: 9.76, origin: "rentIndex", caveat: expect.stringContaining("Mietspiegel) of Testhausen") });
    expect(picked.json().valuation.rentIndex).toMatchObject({ value: 9.76, monthlyEur: 927, borrowed: false, rentLevel: null, validFrom: "2025-01-01" });

    const owned = await home.patch({ valuation: { rentEurPerM2: 13 } });
    expect(rentOf(owned.json())).toEqual({ value: 13, origin: "owner" });
    expect(owned.json().valuation.rentIndex).toMatchObject({ value: 9.76 });
    await app.close();
  });

  it("gives a neighbouring town nothing until the owner picks an index", async () => {
    const app = await setup();
    await put(app, testhausen);
    const home = await save(app, { city: "Nebendorf" });
    expect((await home.detail()).valuation.rentIndex).toBeNull();
    const picked = (await home.patch({ valuation: { rentIndex: { id: testhausen.id, options: [] } } })).json();
    expect(picked.valuation.rentIndex).toMatchObject({ value: 9.2, borrowed: true, city: "Testhausen", rentLevel: null });
    expect(rentOf(picked)).toMatchObject({ origin: "rentIndex", caveat: expect.stringContaining("not compared") });
    await app.close();
  });

  it("checks the choice when it is set, and reports a key a newer index lacks", async () => {
    const app = await setup();
    await put(app, testhausen);
    await put(app, { ...testhausen, id: "elsewhere", municipalities: ["Anderswo"] });
    const home = await save(app);
    const choose = (id: string, options: string[]) => home.patch({ valuation: { rentIndex: { id, options } } });
    for (const [id, options] of [
      ["missing", []],
      ["elsewhere", []],
      [testhausen.id, ["gone"]],
      [testhausen.id, ["house"]],
      [testhausen.id, ["good", "simple"]],
    ] as const) {
      expect((await choose(id, [...options])).statusCode).toBe(400);
    }
    expect((await home.patch({ valuation: { rentIndex: { id: testhausen.id } } })).statusCode).toBe(400);
    expect((await choose(testhausen.id, ["good", "lift"])).statusCode).toBe(200);

    await put(app, { ...testhausen, groups: testhausen.groups.filter((group) => group.key !== "lift") });
    // Another change is not blocked by the key that is gone.
    const later = await home.patch({ valuation: { sourceNote: "invented" } });
    expect(later.statusCode).toBe(200);
    expect(later.json().valuation.rentIndex).toMatchObject({ value: 9.76, ignored: ["lift"] });
    expect((await home.patch({ valuation: { rentIndex: null } })).json().valuation.rentIndex).toMatchObject({ value: 9.2 });
    await app.close();
  });

  it("checks the choice in the MCP tool too", async () => {
    const app = await setup();
    await put(app, testhausen);
    const home = await save(app);
    const call = await app.inject({
      method: "POST",
      url: "/mcp",
      headers,
      payload: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "update_listing", arguments: { id: home.id, valuation: { rentIndex: { id: testhausen.id, options: ["gone"] } } } },
      },
    });
    expect(call.body).toContain("has no option");
    await app.close();
  });

  it("never changes score, verdict, flags or max offer", async () => {
    const app = await setup();
    const home = await save(app);
    await home.patch({ valuation: { landEurPerM2: 300, modernisationPoints: 4 } });
    const without = await home.detail();
    await put(app, testhausen);
    const withIndex = await home.detail();
    expect(without.valuation.income.value).toBeNull();
    expect(withIndex.valuation.income.value).toBeGreaterThan(0);
    const scored = ({ analysis, maxOffer }: typeof without) => ({ score: analysis.score, verdict: analysis.verdict, flags: analysis.flags, maxOffer });
    expect(scored(withIndex)).toEqual(scored(without));
    expect(scored(withIndex).score).toEqual(expect.any(Number));
    await app.close();
  });
});
