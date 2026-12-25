import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

describe("simulate_analysis clock", () => {
  clearIngestTokenAfterEach();
  afterEach(() => vi.unstubAllEnvs());

  it("takes a building's age from the server's today, like the detail response", async () => {
    process.env.INGEST_TOKEN = "test-token";
    // Far enough ahead that the upkeep factor differs from the one of the host clock's year.
    vi.stubEnv("DEMO_NOW", "2070-06-01T09:00:00.000Z");
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const saved = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: { title: "House", priceEur: 300000, livingAreaM2: 80, city: "Darmstadt", state: "HE", propertyType: "house", offer: "buy", yearBuilt: 2020, energyClass: "C" },
    });
    const { id } = saved.json();
    const detail = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    const response = await app.inject({
      method: "POST",
      url: "/mcp",
      headers,
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "simulate_analysis", arguments: { id } } },
    });
    const { baseline } = JSON.parse(response.json().result.content[0].text);
    expect(detail.analysis.monthlyTotal).not.toBeNull();
    expect(baseline.monthlyTotal).toBe(detail.analysis.monthlyTotal);
    await app.close();
  });
});
