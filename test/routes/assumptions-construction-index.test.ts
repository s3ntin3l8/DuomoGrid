import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { settings } from "../../src/db/schema.js";
import { CONSTRUCTION_CSV } from "../fixtures/construction-index.js";
import { makeZipOf } from "../helpers/xlsx.js";

const headers = { authorization: "Bearer test-token" };

/** GENESIS answers with the sample table, everything else with one interest rate. */
function stubFetch(csv = CONSTRUCTION_CSV) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) =>
      String(input).includes("genesis.destatis.de")
        ? new Response(makeZipOf({ "table.csv": csv }))
        : new Response('"";name;\n2026-09;3,91;\n'),
    ),
  );
}

async function app() {
  // The env plugin reads the token once, when the app is built.
  vi.stubEnv("DESTATIS_API_TOKEN", "test-token");
  vi.stubEnv("INGEST_TOKEN", "test-token");
  const built = await buildApp();
  vi.unstubAllEnvs();
  return built;
}

describe("the construction price index through /assumptions", () => {
  beforeEach(async () => {
    const built = await app();
    built.db.delete(settings).where(inArray(settings.key, ["assumptions", "market:snapshot"])).run();
    await built.close();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("accepts the suggestion and moves it on a refresh", async () => {
    stubFetch();
    const server = await app();
    const accepted = await server.inject({ method: "PUT", url: "/assumptions", headers, payload: { accept: ["constructionCostIndex"] } });
    expect(accepted.json().suggestions.constructionCostIndex).toMatchObject({ value: 200.1, asOf: "2026-Q3" });
    expect(accepted.json().assumptions).toMatchObject({
      constructionCostIndex: 200.1,
      constructionCostIndexProvenance: { source: "market", asOf: "2026-Q3" },
    });

    // The next quarter is published.
    stubFetch(CONSTRUCTION_CSV.replace(";...;", ";143,0;"));
    const refreshed = await server.inject({ method: "POST", url: "/assumptions/refresh", headers });
    expect(refreshed.json().assumptions).toMatchObject({
      constructionCostIndex: 201.9,
      constructionCostIndexProvenance: { source: "market", asOf: "2026-Q4" },
    });
    await server.close();
  });

  it("keeps the index the owner typed on a refresh", async () => {
    stubFetch();
    const server = await app();
    await server.inject({
      method: "PUT",
      url: "/assumptions",
      headers,
      payload: { constructionCostIndex: 170, constructionCostIndexProvenance: { source: "user", asOf: null, note: null } },
    });
    const refreshed = await server.inject({ method: "POST", url: "/assumptions/refresh", headers });
    expect(refreshed.json().assumptions.constructionCostIndex).toBe(170);
    await server.close();
  });

  it("serves the stored index after a restart without a network", async () => {
    stubFetch();
    const server = await app();
    await server.inject({ method: "GET", url: "/assumptions", headers });
    expect(server.db.select().from(settings).where(eq(settings.key, "market:snapshot")).all()).toHaveLength(1);
    await server.close();

    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 500 })));
    const restarted = await app();
    const res = await restarted.inject({ method: "GET", url: "/assumptions", headers });
    expect(res.json().suggestions.constructionCostIndex).toMatchObject({ value: 200.1, asOf: "2026-Q3" });
    await restarted.close();
  });
});
