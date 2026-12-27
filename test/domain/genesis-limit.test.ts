import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchTable, genesisRetry } from "../../src/domain/genesis.js";
import { readMarketSnapshot } from "../../src/domain/suggestions.js";
import { energyCsv, genesisAnswer, LIMIT_BODY, limitResponse } from "../fixtures/genesis-limit.js";

const credentials = { username: ["token", "value"].join("-") };
const originalWait = genesisRetry.wait;
const waits: number[] = [];

beforeEach(() => {
  waits.length = 0;
  genesisRetry.wait = async (ms) => {
    waits.push(ms);
  };
});

afterEach(() => {
  genesisRetry.wait = originalWait;
});

/** A fetcher that answers GENESIS through `genesis` and everything else with one interest rate. */
function market(genesis: (init?: RequestInit) => Promise<Response> | Response): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) =>
    String(input).includes("genesis.destatis.de") ? genesis(init) : new Response('"";name;\n2026-09;3,91;\n')) as typeof fetch;
}

describe("the GENESIS request limit", () => {
  it("reads all three tables when overlapping requests are refused", async () => {
    let open = 0;
    const snapshot = await readMarketSnapshot(
      credentials,
      market(async (init) => {
        if (open > 0) return limitResponse();
        open += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        open -= 1;
        return genesisAnswer(init);
      }),
    );
    expect(snapshot.energy).toMatchObject({ electricityEurPerKwh: 0.36, gasEurPerKwh: 0.12 });
    expect(snapshot.construction?.value).toBe(200.1);
    expect(snapshot.failures).toEqual([]);
    expect(waits).toEqual([]);
  });

  it("tries a refused request again", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(limitResponse()).mockResolvedValueOnce(new Response(energyCsv()));
    await expect(fetchTable("t", credentials, fetcher as unknown as typeof fetch)).resolves.toHaveLength(3);
    expect(waits).toEqual([2000]);
  });

  it("gives up after three refusals and says why", async () => {
    const fetcher = vi.fn(async () => limitResponse());
    const snapshot = await readMarketSnapshot(credentials, market(fetcher));
    expect(snapshot.energy).toBeNull();
    expect(snapshot.construction).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(9);
    expect(waits).toEqual([2000, 5000, 2000, 5000, 2000, 5000]);
    expect(snapshot.failures).toContainEqual({
      table: "61261-0002",
      reason: `GENESIS lookup failed (404, code 6): ${LIMIT_BODY.Content}`,
    });
  });

  it("retries no other failure, and the next call still runs", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ Code: 15, Content: "no" }), { status: 401 }));
    await expect(fetchTable("t", credentials, fetcher as unknown as typeof fetch)).rejects.toThrow("(401, code 15): no");
    await expect(fetchTable("t", credentials, fetcher as unknown as typeof fetch)).rejects.toThrow("401");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([]);
  });

  it("keeps the credentials out of the error", async () => {
    const secrets = { username: ["token", "value"].join("-"), password: ["pass", "phrase"].join("-") };
    const echo = `bad ${secrets.username} ${secrets.password}`;
    const refused = (async () => new Response(JSON.stringify({ Code: 1, Content: echo }), { status: 401 })) as typeof fetch;
    const thrown = (async () => {
      throw new Error(echo);
    }) as typeof fetch;
    for (const fetcher of [refused, thrown]) {
      const error = (await fetchTable("t", secrets, fetcher).catch((caught: unknown) => caught)) as Error;
      expect(error.message).toContain("bad *** ***");
      expect(error.message).not.toContain(secrets.username);
      expect(error.message).not.toContain(secrets.password);
      expect(error.cause).toBeUndefined();
    }
  });
});
