import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { assumptionSets, settings } from "../../src/db/schema.js";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

const headers = { authorization: "Bearer test-token" };

type App = Awaited<ReturnType<typeof buildApp>>;

async function putLive(app: App, payload: Record<string, unknown>) {
  const res = await app.inject({ method: "PUT", url: "/assumptions", headers, payload });
  expect(res.statusCode).toBe(200);
}

async function live(app: App) {
  return (await app.inject({ method: "GET", url: "/assumptions", headers })).json().assumptions;
}

function create(app: App, name: unknown) {
  return app.inject({ method: "POST", url: "/assumptions/sets", headers, payload: { name } });
}

async function list(app: App) {
  return (await app.inject({ method: "GET", url: "/assumptions/sets", headers })).json();
}

function update(app: App, id: string, payload: Record<string, unknown>) {
  return app.inject({ method: "PUT", url: `/assumptions/sets/${id}`, headers, payload });
}

function activate(app: App, id: string) {
  return app.inject({ method: "POST", url: `/assumptions/sets/${id}/activate`, headers });
}

describe("routes/assumptions sets", () => {
  let app: App;

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
    // The test file shares one database.
    app.db.delete(assumptionSets).run();
    app.db.delete(settings).where(eq(settings.key, "assumptions")).run();
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
  });

  it("stores the live assumptions under a name and lists them", async () => {
    await putLive(app, { equityMode: "eur", equityEur: 80000, interestPercent: 4.2, monthlyBudgetEur: 2100 });
    const res = await create(app, "  Everyday  ");
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: "Everyday",
      updatedAt: expect.any(String),
      assumptions: expect.objectContaining({ equityEur: 80000, interestPercent: 4.2, monthlyBudgetEur: 2100 }),
      summary: { equityEur: 80000, interestPercent: 4.2, monthlyBudgetEur: 2100 },
    });
    expect(await list(app)).toEqual([res.json()]);
  });

  it("states no equity amount for a set that uses a percentage", async () => {
    const res = await create(app, "Percent");
    expect(res.json().summary).toEqual({ equityEur: null, interestPercent: DEFAULT_ASSUMPTIONS.interestPercent, monthlyBudgetEur: null });
  });

  it("leaves a stored set alone when the live assumptions are saved", async () => {
    await putLive(app, { interestPercent: 3 });
    await create(app, "Plan");
    await putLive(app, { interestPercent: 5 });
    expect((await list(app))[0].summary.interestPercent).toBe(3);
  });

  it("renames a set without touching its values, and overwrites them on request", async () => {
    await putLive(app, { interestPercent: 3 });
    const { id } = (await create(app, "Plan")).json();
    await putLive(app, { interestPercent: 5 });

    const renamed = await update(app, id, { name: "PLAN" });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({ name: "PLAN", summary: { interestPercent: 3 } });

    const overwritten = await update(app, id, { fromCurrent: true });
    expect(overwritten.json()).toMatchObject({ name: "PLAN", summary: { interestPercent: 5 } });

    await putLive(app, { interestPercent: 6 });
    const both = await update(app, id, { name: "Rates rise", fromCurrent: true });
    expect(both.json()).toMatchObject({ name: "Rates rise", summary: { interestPercent: 6 } });
    expect(await list(app)).toEqual([both.json()]);
  });

  it("refuses an update that asks for nothing", async () => {
    const { id } = (await create(app, "Plan")).json();
    expect((await update(app, id, {})).statusCode).toBe(400);
    expect((await update(app, id, { fromCurrent: false })).statusCode).toBe(400);
  });

  it("deletes a set", async () => {
    const { id } = (await create(app, "Plan")).json();
    const res = await app.inject({ method: "DELETE", url: `/assumptions/sets/${id}`, headers });
    expect(res.statusCode).toBe(204);
    expect(await list(app)).toEqual([]);
  });

  it("answers 409 to a name that is taken, ignoring case", async () => {
    await create(app, "Zuschuss Ältere");
    expect((await create(app, "zuschuss ältere")).statusCode).toBe(409);
    const { id } = (await create(app, "Other")).json();
    expect((await update(app, id, { name: "ZUSCHUSS ÄLTERE" })).statusCode).toBe(409);
  });

  it("answers 400 to an empty, too long or missing name", async () => {
    const { id } = (await create(app, "x".repeat(40))).json();
    for (const name of ["", "   ", "x".repeat(41), 7, undefined]) {
      expect((await create(app, name)).statusCode, String(name)).toBe(400);
    }
    for (const name of ["", "x".repeat(41), null]) {
      expect((await update(app, id, { name })).statusCode, String(name)).toBe(400);
    }
    expect(await list(app)).toHaveLength(1);
  });

  it("answers 404 for an unknown id", async () => {
    const id = "00000000-0000-0000-0000-000000000000";
    expect((await update(app, id, { name: "Plan" })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/assumptions/sets/${id}`, headers })).statusCode).toBe(404);
    expect((await activate(app, id)).statusCode).toBe(404);
  });

  it("activates a set, with the provenance it was stored with", async () => {
    await putLive(app, { interestPercent: 3.1 });
    const { id } = (await create(app, "Market")).json();
    app.db
      .update(assumptionSets)
      .set({ body: JSON.stringify({ interestPercent: 3.1, interestProvenance: { source: "market", asOf: "2026-09", note: null } }) })
      .where(eq(assumptionSets.id, id))
      .run();
    await putLive(app, { interestPercent: 5 });

    const res = await activate(app, id);
    expect(res.statusCode).toBe(200);
    const read = (await app.inject({ method: "GET", url: "/assumptions", headers })).json();
    expect(Object.keys(res.json()).sort()).toEqual(Object.keys(read).sort());
    expect(res.json().assumptions).toEqual(read.assumptions);
    expect(read.assumptions.interestPercent).toBe(3.1);
    expect(read.assumptions.interestProvenance).toEqual({ source: "market", asOf: "2026-09", note: null });
  });

  it("gives a field the stored body lacks its default, and drops a value the analysis cannot read", async () => {
    await putLive(app, { horizonYears: 30, termYears: 20 });
    const { id } = (await create(app, "Old")).json();
    app.db
      .update(assumptionSets)
      .set({ body: JSON.stringify({ termYears: 10, fixedYears: 25 }) })
      .where(eq(assumptionSets.id, id))
      .run();

    await activate(app, id);
    const assumptions = await live(app);
    expect(assumptions.horizonYears).toBe(DEFAULT_ASSUMPTIONS.horizonYears);
    expect(assumptions.termYears).toBe(10);
    expect(assumptions.fixedYears).toBe(10);
  });

  it("reads the targets by property type as null for a set saved before they existed", async () => {
    const none = { apartment: null, house: null, multi: null };
    await putLive(app, { targetEurPerM2ByType: { apartment: 5000, house: 3200, multi: 2100 } });
    const { id } = (await create(app, "Before")).json();
    app.db
      .update(assumptionSets)
      .set({ body: JSON.stringify({ targetEurPerM2: 4000 }) })
      .where(eq(assumptionSets.id, id))
      .run();

    expect((await list(app))[0].assumptions.targetEurPerM2ByType).toEqual(none);
    expect((await activate(app, id)).json().assumptions.targetEurPerM2ByType).toEqual(none);
    expect((await live(app)).targetEurPerM2ByType).toEqual(none);
  });

  it("reads a stored body that is not JSON as the defaults", async () => {
    await putLive(app, { interestPercent: 5 });
    const { id } = (await create(app, "Broken")).json();
    app.db.update(assumptionSets).set({ body: "{" }).where(eq(assumptionSets.id, id)).run();

    expect((await list(app))[0].summary.interestPercent).toBe(DEFAULT_ASSUMPTIONS.interestPercent);
    expect((await activate(app, id)).json().assumptions).toEqual(DEFAULT_ASSUMPTIONS);
  });

  it("moves a market value in the live assumptions on refresh, and not inside a stored set", async () => {
    const market = { interestPercent: 3.1, interestProvenance: { source: "market", asOf: "2026-08", note: null } };
    app.db.insert(settings).values({ key: "assumptions", value: JSON.stringify(market) }).run();
    const { id } = (await create(app, "Plan")).json();
    const stored = () => app.db.select().from(assumptionSets).where(eq(assumptionSets.id, id)).all()[0]?.body;
    const before = stored();
    // A Bundesbank answer with one observation, for every series.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Dezimalstellen;2;\n2026-09;3,91;\n")),
    );

    const res = await app.inject({ method: "POST", url: "/assumptions/refresh", headers });
    expect(res.statusCode).toBe(200);
    expect((await live(app)).interestPercent).toBe(3.91);
    expect(stored()).toBe(before);
    expect(JSON.parse(before!)).toMatchObject(market);
  });

  const routes = [
    ["GET", "/assumptions/sets"],
    ["POST", "/assumptions/sets"],
    ["PUT", "/assumptions/sets/some-id"],
    ["DELETE", "/assumptions/sets/some-id"],
    ["POST", "/assumptions/sets/some-id/activate"],
  ] as const;

  it("answers 401 without the token and 503 when none is configured", async () => {
    for (const [method, url] of routes) {
      expect((await app.inject({ method, url })).statusCode, url).toBe(401);
      const wrong = await app.inject({ method, url, headers: { authorization: "Bearer nope" } });
      expect(wrong.statusCode, url).toBe(401);
    }
    await app.close();

    process.env.INGEST_TOKEN = "";
    app = await buildApp();
    for (const [method, url] of routes) {
      expect((await app.inject({ method, url, headers })).statusCode, url).toBe(503);
    }
  });
});
