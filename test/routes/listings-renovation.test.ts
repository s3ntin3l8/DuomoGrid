import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { executeAgentTool } from "../../src/mcp/tools.js";

const headers = { authorization: "Bearer test-token" };
const body = {
  v: 1,
  source: "manual",
  sourceUrl: "https://example.test/renovation",
  externalId: "renovation-1",
  title: "Flat in need of work",
  offer: "buy",
  priceEur: 400000,
  livingAreaM2: 80,
  city: "Frankfurt",
  state: "HE",
  propertyType: "apartment",
};

describe("renovation budget over the API", () => {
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

  const patch = (target: string, payload: object) => app.inject({ method: "PATCH", url: `/listings/${target}`, headers, payload });
  const read = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();

  it("is written by PATCH, reaches the analysis and survives a re-save", async () => {
    const before = await read();
    expect(before.renovationEur).toBeNull();
    const patched = (await patch(id, { renovationEur: 50000 })).json();
    expect(patched.renovationEur).toBe(50000);
    expect(patched.analysis.cashToCloseEur).toBe(before.analysis.cashToCloseEur + 50000);
    expect(patched.analysisInputs.market.worksEur).toBe(50000);
    await app.inject({ method: "POST", url: "/listings", headers, payload: { ...body, renovationEur: 1 } });
    expect((await read()).renovationEur).toBe(50000);
  });

  it("refuses anything but a positive number or null, and a rental", async () => {
    expect((await patch(id, { renovationEur: 0 })).statusCode).toBe(400);
    expect((await patch(id, { renovationEur: "5" })).statusCode).toBe(400);
    const rental = (
      await app.inject({ method: "POST", url: "/listings", headers, payload: { ...body, externalId: "renovation-2", sourceUrl: "", offer: "rent", priceEur: 900 } })
    ).json().id;
    expect((await patch(rental, { renovationEur: 1000 })).statusCode).toBe(400);
  });

  it("can be set and simulated by the MCP tools", async () => {
    const deps = { db: app.db, encryption: app.encryption, envConfig: app.config };
    await executeAgentTool(deps, "update_listing", { id, renovationEur: 30000 });
    expect((await read()).renovationEur).toBe(30000);
    const run = async (args: object) =>
      (await executeAgentTool(deps, "simulate_analysis", { id, ...args })).result as {
        baseline: { cashToCloseEur: number };
        simulated: { cashToCloseEur: number; worksEur: number | null };
      };
    const kept = await run({});
    expect(kept.simulated.worksEur).toBe(30000);
    const none = await run({ renovationEur: 0 });
    expect(none.simulated.worksEur).toBeNull();
    expect(none.simulated.cashToCloseEur).toBe(kept.baseline.cashToCloseEur - 30000);
    await executeAgentTool(deps, "update_listing", { id, renovationEur: null });
    expect((await read()).renovationEur).toBeNull();
  });

  it("is not set by MCP to anything but a positive number or null", async () => {
    const deps = { db: app.db, encryption: app.encryption, envConfig: app.config };
    const refused = await executeAgentTool(deps, "update_listing", { id, renovationEur: -1 });
    expect(refused.result).toHaveProperty("error");
    expect(refused.summary).toContain("Invalid listing update");
    expect((await read()).renovationEur).toBeNull();
  });
});
