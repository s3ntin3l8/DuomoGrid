import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";

const headers = { authorization: "Bearer test-token" };
const body = {
  v: 1,
  source: "manual",
  sourceUrl: "https://example.test/heating-in-fee",
  externalId: "heating-1",
  title: "Flat with central heating",
  offer: "buy",
  priceEur: 400000,
  livingAreaM2: 80,
  city: "Frankfurt",
  state: "HE",
  propertyType: "apartment",
  energyKwh: 100,
  condoFeeEur: 300,
};

describe("heating in the condo fee over the API", () => {
  let app: FastifyInstance;
  let id: string;

  beforeAll(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
    id = (await app.inject({ method: "POST", url: "/listings", headers, payload: body })).json().id;
  });

  afterAll(async () => {
    await app.close();
  });

  const create = async (extra: object, externalId: string) =>
    (await app.inject({ method: "POST", url: "/listings", headers, payload: { ...body, externalId, sourceUrl: "", ...extra } })).json().id as string;
  const patch = (target: string, payload: object) => app.inject({ method: "PATCH", url: `/listings/${target}`, headers, payload });
  const read = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();

  it("is written by PATCH, reaches the analysis, survives a re-save and is cleared by null", async () => {
    const before = await read();
    expect(before.heatingInCondoFee).toBeNull();
    const patched = (await patch(id, { heatingInCondoFee: true })).json();
    expect(patched.heatingInCondoFee).toBe(true);
    expect(patched.analysis.monthlyTotal).toBe(before.analysis.monthlyTotal - before.analysis.monthlyHeating);
    expect(patched.analysisInputs.market.heatingInCondoFee).toBe(true);
    await app.inject({ method: "POST", url: "/listings", headers, payload: { ...body, heatingInCondoFee: false } });
    expect((await read()).heatingInCondoFee).toBe(true);
    expect((await patch(id, { heatingInCondoFee: false })).json().analysis.monthlyTotal).toBe(before.analysis.monthlyTotal);
    expect((await patch(id, { heatingInCondoFee: null })).json().heatingInCondoFee).toBeNull();
  });

  it("refuses another value, a rental and a listing without a condo fee", async () => {
    expect((await patch(id, { heatingInCondoFee: "yes" })).statusCode).toBe(400);
    const rental = await create({ offer: "rent", priceEur: 900 }, "heating-2");
    const bare = await create({ condoFeeEur: null }, "heating-3");
    for (const value of [true, false]) {
      expect((await patch(rental, { heatingInCondoFee: value })).statusCode).toBe(400);
      expect((await patch(bare, { heatingInCondoFee: value })).statusCode).toBe(400);
    }
    expect((await patch(bare, { heatingInCondoFee: null })).statusCode).toBe(200);
    // A fee set or cleared in the same request counts.
    expect((await patch(bare, { condoFeeEur: null, heatingInCondoFee: true })).statusCode).toBe(400);
    expect((await patch(bare, { condoFeeEur: 250, heatingInCondoFee: true })).statusCode).toBe(200);
  });
});
