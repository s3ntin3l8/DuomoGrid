import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { settings } from "../../src/db/schema.js";
import { genesisRetry } from "../../src/domain/genesis.js";
import { genesisAnswer, limitResponse } from "../fixtures/genesis-limit.js";

const headers = { authorization: "Bearer test-token" };
const TOKEN = ["genesis", "secret", "value"].join("-");
const originalWait = genesisRetry.wait;

/** GENESIS answers through `genesis`, everything else with one interest rate. */
function stubFetch(genesis: (init?: RequestInit) => Response) {
  const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) =>
    String(input).includes("genesis.destatis.de") ? genesis(init) : new Response('"";name;\n2026-09;3,91;\n'),
  );
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

const failing = (table: string, response: () => Response) => (init?: RequestInit) =>
  String(init?.body).includes(table) ? response() : genesisAnswer(init);

async function app() {
  // The env plugin reads the token once, when the app is built.
  vi.stubEnv("DESTATIS_API_TOKEN", TOKEN);
  vi.stubEnv("INGEST_TOKEN", "test-token");
  const built = await buildApp();
  vi.unstubAllEnvs();
  return built;
}

const refresh = async (server: Awaited<ReturnType<typeof app>>) =>
  (await server.inject({ method: "POST", url: "/assumptions/refresh", headers })).json();

describe("/assumptions when a GENESIS table cannot be read", () => {
  beforeEach(async () => {
    genesisRetry.wait = async () => undefined;
    const built = await app();
    built.db.delete(settings).where(inArray(settings.key, ["assumptions", "market:snapshot"])).run();
    await built.close();
  });

  afterEach(() => {
    genesisRetry.wait = originalWait;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps the last known index and tries again after the short window", async () => {
    stubFetch(genesisAnswer);
    const server = await app();
    const good = await refresh(server);
    expect(good.market.note).toBeNull();

    const fetcher = stubFetch(failing("61261-0002", () => new Response("boom", { status: 500 })));
    const after = await refresh(server);
    expect(after.market.construction).toEqual(good.market.construction);
    expect(after.suggestions.constructionCostIndex).toEqual(good.suggestions.constructionCostIndex);
    expect(after.market.note).toBe(
      "The construction price index could not be read. The last known values are still in use. The rates are current.",
    );
    expect(after.market).not.toHaveProperty("failures");

    const calls = fetcher.mock.calls.length;
    await server.inject({ method: "GET", url: "/assumptions", headers });
    expect(fetcher.mock.calls.length).toBe(calls);
    const warn = vi.spyOn(server.log, "warn");
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 6 * 60 * 1000);
    await server.inject({ method: "GET", url: "/assumptions", headers });
    // The background read logs its failed table once it is through, so nothing outlives the server.
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(fetcher.mock.calls.length).toBeGreaterThan(calls);
    await server.close();
  });

  it("keeps the last known gas price when only its table fails", async () => {
    stubFetch(genesisAnswer);
    const server = await app();
    await refresh(server);
    stubFetch(failing("61243-0010", () => new Response("boom", { status: 500 })));
    const after = await refresh(server);
    expect(after.market.energy).toMatchObject({ electricityEurPerKwh: 0.36, gasEurPerKwh: 0.12, gasAsOf: "2026-H1" });
    expect(after.market.note).toMatch(/energy prices could not be read\. The last known values/);
    await server.close();
  });

  it("keeps the last known electricity price when only its table fails", async () => {
    stubFetch(genesisAnswer);
    const server = await app();
    const good = await refresh(server);
    stubFetch(failing("61243-0001", () => new Response("boom", { status: 500 })));
    const after = await refresh(server);
    expect(after.market.energy).toMatchObject({
      electricityEurPerKwh: 0.36,
      electricityAsOf: good.market.energy.electricityAsOf,
      gasEurPerKwh: 0.12,
    });
    expect(after.market.note).toMatch(/energy prices could not be read\. The last known values/);
    await server.close();
  });

  it("names a price that is missing on the first read", async () => {
    stubFetch(failing("61243-0010", () => new Response("boom", { status: 500 })));
    const server = await app();
    const body = await refresh(server);
    expect(body.market.energy).toMatchObject({ electricityEurPerKwh: 0.36, gasEurPerKwh: null });
    expect(body.market.note).toBe("The energy prices could not be read. The rates are current.");
    await server.close();
  });

  it("logs the reason once per read, without the token", async () => {
    stubFetch(failing("61261-0002", limitResponse));
    const server = await app();
    const warn = vi.spyOn(server.log, "warn");
    const body = await refresh(server);
    expect(body.market.construction).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain("61261-0002: GENESIS lookup failed (404, code 6)");
    expect(logged).not.toContain(TOKEN);
    await server.close();
  });
});
