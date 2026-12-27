import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { executeAgentTool } from "../../src/mcp/tools.js";

const headers = { authorization: "Bearer test-token" };
const body = {
  v: 1,
  source: "manual",
  sourceUrl: "https://example.test/plot",
  externalId: "plot-1",
  title: "Plot",
  offer: "buy",
  priceEur: 100000,
  plotAreaM2: 500,
  city: "Neenstetten",
  state: "BW",
  propertyType: "land",
};
const FIGURES = { equityMode: "eur", equityEur: 100000, monthlyBudgetEur: 2500, buildEurPerM2: 3000, buildExtraPercent: 20 };

describe("plot plus house over the API", () => {
  let app: FastifyInstance;
  let id: string;

  const save = async (payload: object) => (await app.inject({ method: "POST", url: "/listings", headers, payload })).json();
  const patch = (target: string, payload: object) => app.inject({ method: "PATCH", url: `/listings/${target}`, headers, payload });
  const read = async (target = id) => (await app.inject({ method: "GET", url: `/listings/${target}`, headers })).json();
  const assume = (payload: object) => app.inject({ method: "PUT", url: "/assumptions", headers, payload });

  beforeAll(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
    await assume(FIGURES);
    id = (await save(body)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it("needs the planned area, changes nothing about the plot and survives a re-save", async () => {
    const before = await read();
    expect(before.plannedLivingAreaM2).toBeNull();
    expect(before.buildProject).toBeNull();
    const patched = await patch(id, { plannedLivingAreaM2: 140 });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().buildProject).toMatchObject({ buildingEur: 420000, ancillaryEur: 84000, transferTaxEur: 5000 });
    await save({ ...body, plannedLivingAreaM2: 1 });
    const after = await read();
    expect(after.plannedLivingAreaM2).toBe(140);
    expect(after.buildProject.loanEur).toBe(after.buildProject.totalEur - 100000);
    expect(after.analysis).toEqual(before.analysis);
    expect(after.maxOffer).toEqual(before.maxOffer);
    expect(after.maxOffer).not.toBeNull();
    const listed = (await app.inject({ method: "GET", url: "/listings", headers })).json();
    expect(listed.find((row: { id: string }) => row.id === id).buildProject).toBeNull();
  });

  it("is null without either assumption", async () => {
    for (const key of ["buildEurPerM2", "buildExtraPercent"]) {
      await assume({ ...FIGURES, [key]: null });
      expect((await read()).buildProject).toBeNull();
    }
    await assume(FIGURES);
    expect((await read()).buildProject).not.toBeNull();
  });

  it("refuses an area that is not positive, and any on something else than land", async () => {
    for (const plannedLivingAreaM2 of [0, -5, "140"]) expect((await patch(id, { plannedLivingAreaM2 })).statusCode).toBe(400);
    for (const other of [
      { propertyType: "house", livingAreaM2: 120 },
      { propertyType: "apartment", livingAreaM2: 80 },
      { offer: "rent", propertyType: "apartment", priceEur: 900 },
    ]) {
      const kind = `${other.propertyType}-${other.offer ?? "buy"}`;
      const saved = (await save({ ...body, externalId: kind, sourceUrl: `https://example.test/${kind}`, ...other })).id;
      expect((await patch(saved, { plannedLivingAreaM2: 140 })).statusCode).toBe(400);
      expect((await read(saved)).buildProject).toBeNull();
    }
  });

  it("is hidden once the listing is corrected to a house, and refused in that same request", async () => {
    const saved = (await save({ ...body, externalId: "plot-2", sourceUrl: "https://example.test/plot-2" })).id;
    expect((await patch(saved, { propertyType: "house", plannedLivingAreaM2: 140 })).statusCode).toBe(400);
    await patch(saved, { plannedLivingAreaM2: 140 });
    expect((await patch(saved, { propertyType: "house" })).json().buildProject).toBeNull();
  });

  it("takes the building figures from update_assumptions, and keeps them when an impossible one is sent", async () => {
    const deps = { db: app.db, encryption: app.encryption, envConfig: app.config };
    await executeAgentTool(deps, "update_assumptions", { buildEurPerM2: 3500, buildExtraPercent: 0 });
    expect((await read()).buildProject).toMatchObject({ buildingEur: 490000, ancillaryEur: 0 });
    for (const bad of [{ buildEurPerM2: 0 }, { buildExtraPercent: -1 }]) {
      expect((await executeAgentTool(deps, "update_assumptions", bad)).result).toHaveProperty("error");
    }
    expect((await read()).buildProject).toMatchObject({ buildingEur: 490000, ancillaryEur: 0 });
    await executeAgentTool(deps, "update_assumptions", { buildEurPerM2: null });
    expect((await read()).buildProject).toBeNull();
  });
});
