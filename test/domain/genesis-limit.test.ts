import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchConstructionIndex } from "../../src/domain/construction-index.js";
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

  it("waits for real between attempts unless a test replaces the pause", async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      const pause = originalWait(2000).then(() => {
        done = true;
      });
      await vi.advanceTimersByTimeAsync(1999);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await pause;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("names the status of a refusal that is not readable JSON", async () => {
    const fetcher = (async () => new Response("{not json", { status: 502 })) as typeof fetch;
    await expect(fetchTable("t", credentials, fetcher)).rejects.toThrow("GENESIS lookup failed (502).");
  });

  it("passes on a failure that is not an Error", async () => {
    const fetcher = (() => Promise.reject("socket closed")) as typeof fetch;
    await expect(fetchTable("t", credentials, fetcher)).rejects.toThrow("socket closed");
  });

  it("says that an index table holds no usable figure", async () => {
    const snapshot = await readMarketSnapshot(
      credentials,
      market((init) => (String(init?.body).includes("61261-0002") ? new Response(energyCsv()) : genesisAnswer(init))),
    );
    expect(snapshot.construction).toBeNull();
    expect(snapshot.failures).toEqual([{ table: "61261-0002", reason: "The table holds no usable figure." }]);
  });

  it("has no index, without a failure handler, when the request fails", async () => {
    const fetcher = (async () => new Response("boom", { status: 500 })) as typeof fetch;
    await expect(fetchConstructionIndex(credentials, fetcher)).resolves.toBeNull();
  });
});
