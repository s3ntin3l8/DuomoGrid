import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { answer, zone } from "../helpers/flood.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

function payload(externalId: string, point: object) {
  return {
    v: 1,
    source: "immobilienscout24",
    sourceUrl: `https://www.immobilienscout24.de/expose/${externalId}`,
    externalId,
    title: "Invented apartment",
    priceEur: 400000,
    livingAreaM2: 80,
    city: "Hamburg",
    state: "HH",
    propertyType: "apartment",
    listingKind: "sale",
    ...point,
  };
}

const EXACT = { latitude: 51, longitude: 13 };

async function setup(lookup: "on" | "off" = "on", body = answer(zone("medium"))) {
  process.env.INGEST_TOKEN = "test-token";
  process.env.FLOOD_LOOKUP = lookup;
  const app = await buildApp();
  const request = vi.fn<typeof fetch>(async () => new Response(body));
  // The land value services are asked too; only the flood map's requests are counted.
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    if (!input.startsWith("https://geoportal.bafg.de/")) throw new Error("not stubbed");
    return request(input, init);
  });
  const create = async (externalId: string, point: object = EXACT) =>
    (await app.inject({ method: "POST", url: "/listings", headers, payload: payload(externalId, point) })).json().id as string;
  const detail = async (id: string, query = "") => (await app.inject({ method: "GET", url: `/listings/${id}${query}`, headers })).json();
  const patch = async (id: string, change: object) =>
    (await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: change })).json();
  const stored = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
  /** The lookup runs after the answer, so wait until the detail no longer says pending. */
  const settled = async (id: string) => {
    let found = await detail(id);
    await vi.waitFor(async () => {
      found = await detail(id);
      expect(found.flood.status).not.toBe("pending");
    });
    return found;
  };
  return { app, request, create, detail, patch, stored, settled };
}

describe("the flood zone of a listing", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    process.env.FLOOD_LOOKUP = "off";
    vi.useRealTimers();
  });

  it("asks once for two quick detail requests, never from the list, and keeps the answer 180 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, create, detail, settled } = await setup();
    try {
      const id = await create("901");
      const listed = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(listed[0].flood).toBeNull();
      expect(request).not.toHaveBeenCalled();

      const [first, second] = await Promise.all([detail(id), detail(id)]);
      expect([first.flood.status, second.flood.status]).toEqual(["pending", "pending"]);
      expect((await settled(id)).flood).toEqual({ status: "mapped", likelihood: "medium", checkedAt: "2026-01-01T00:00:00.000Z" });
      expect(request).toHaveBeenCalledTimes(1);
      expect(request.mock.calls[0][1]).toMatchObject({ redirect: "error" });

      vi.setSystemTime(new Date("2026-06-29T00:00:00.000Z"));
      expect((await detail(id)).flood.status).toBe("mapped");
      vi.setSystemTime(new Date("2026-07-01T00:00:00.000Z"));
      expect((await detail(id)).flood.status).toBe("pending");
      await settled(id);
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it.each([
    ["an approximate point", { ...EXACT, locationPrecision: "approximate" }],
    ["no point", {}],
  ])("asks nothing for %s", async (_name, point) => {
    const { app, request, create, detail } = await setup();
    try {
      const id = await create("902", point);
      expect((await detail(id)).flood).toEqual({ status: "needsExactPoint", likelihood: null, checkedAt: null });
      expect(request).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it("asks nothing when turned off", async () => {
    const { app, request, create, detail } = await setup("off");
    try {
      const id = await create("903");
      expect((await detail(id)).flood.status).toBe("off");
      expect(request).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it("asks again about a moved point, and a write or a cleared point empties the columns", async () => {
    const { app, request, create, patch, stored, settled } = await setup();
    try {
      const id = await create("904");
      await settled(id);
      expect((await patch(id, { notes: "x" })).flood.status).toBe("mapped");
      expect((await patch(id, { latitude: 51.001, longitude: 13 })).flood).toBeNull();
      expect(stored(id)).toMatchObject({ floodStatus: null, floodLikelihood: null, floodCheckedAt: null });
      expect(request).toHaveBeenCalledTimes(1);
      await settled(id);
      expect(request).toHaveBeenCalledTimes(2);

      // A re-save with the same point keeps the answer, one with another point empties it.
      await create("904", { latitude: 51.001, longitude: 13 });
      expect(stored(id).floodStatus).toBe("mapped");
      await create("904", { latitude: 51.002, longitude: 13 });
      expect(stored(id)).toMatchObject({ floodStatus: null, floodLikelihood: null, floodCheckedAt: null });

      await settled(id);
      expect((await patch(id, { clearPoint: true })).flood.status).toBe("needsExactPoint");
      expect(stored(id).floodStatus).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("does not store a failure, and holds the point for five minutes unless asked by hand", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, create, detail, stored, settled } = await setup("on", "<html></html>");
    try {
      const id = await create("905");
      expect((await settled(id)).flood).toEqual({ status: "failed", likelihood: null, checkedAt: null });
      expect(stored(id).floodStatus).toBeNull();
      expect(request).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date("2026-01-01T00:04:00.000Z"));
      expect((await detail(id)).flood.status).toBe("failed");
      expect(request).toHaveBeenCalledTimes(1);
      expect((await detail(id, "?retry=lookups")).flood.status).toBe("pending");
      await settled(id);
      expect(request).toHaveBeenCalledTimes(2);

      vi.setSystemTime(new Date("2026-01-01T00:10:00.000Z"));
      expect((await detail(id)).flood.status).toBe("pending");
      await settled(id);
      expect(request).toHaveBeenCalledTimes(3);
    } finally {
      await app.close();
    }
  });

  it("changes no score, verdict or other flag than flood_zone", async () => {
    const { app, create, detail } = await setup();
    try {
      const id = await create("906");
      const judged = async () => {
        const { analysis, maxOffer } = await detail(id);
        const flags = analysis.flags.filter((flag: { code: string }) => flag.code !== "flood_zone");
        return { analysis: { ...analysis, flags }, maxOffer };
      };
      const before = await judged();
      const cases = [
        { floodStatus: "none", floodLikelihood: null },
        { floodStatus: "mapped", floodLikelihood: "high" },
        { floodStatus: "mapped", floodLikelihood: "low" },
      ];
      for (const columns of cases) {
        app.db.update(listings).set({ ...columns, floodCheckedAt: new Date().toISOString() }).where(eq(listings.id, id)).run();
        expect((await detail(id)).flood.status).toBe(columns.floodStatus);
        expect(await judged()).toEqual(before);
      }
    } finally {
      await app.close();
    }
  });
});

describe("the flood_zone flag", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    process.env.FLOOD_LOOKUP = "off";
    vi.useRealTimers();
  });

  const flagsOf = (row: { analysis: { flags: { code: string; severity: string }[] } }) =>
    row.analysis.flags.filter((flag) => flag.code === "flood_zone").map((flag) => flag.severity);

  it("comes from the cached answer, in the list and the detail, and the list asks nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, create, detail, patch, settled } = await setup("on", answer(zone("medium")));
    const list = async (id: string) =>
      (await app.inject({ method: "GET", url: "/listings", headers })).json().find((row: { id: string }) => row.id === id);
    try {
      const id = await create("981");
      const before = await list(id);
      expect(flagsOf(before)).toEqual([]);
      expect(request).not.toHaveBeenCalled();

      const found = await settled(id);
      expect(flagsOf(found)).toEqual(["warn"]);
      expect(found.analysisInputs.market.flood).toEqual("medium");
      expect(found.analysis.score).toBe(before.analysis.score);
      expect(flagsOf(await list(id))).toEqual(["warn"]);
      expect(request).toHaveBeenCalledTimes(1);

      // An old answer still flags, and the list does not ask again.
      vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));
      expect(flagsOf(await list(id))).toEqual(["warn"]);
      expect(request).toHaveBeenCalledTimes(1);

      // Switched off, the cached answer is not read.
      app.config.FLOOD_LOOKUP = "off";
      expect(flagsOf(await list(id))).toEqual([]);
      expect(flagsOf(await detail(id))).toEqual([]);
      app.config.FLOOD_LOOKUP = "on";

      // A moved point empties the cache, and the flag goes with it.
      await patch(id, { latitude: 49, longitude: 12 });
      expect(flagsOf(await list(id))).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("is not raised by a cached answer of no mapped zone", async () => {
    const { app, create, detail } = await setup("on", answer(zone("medium")));
    try {
      const id = await create("983");
      app.db.update(listings).set({ floodStatus: "none", floodLikelihood: null, floodCheckedAt: new Date().toISOString() }).where(eq(listings.id, id)).run();
      const found = await detail(id);
      expect(found.flood.status).toBe("none");
      expect(flagsOf(found)).toEqual([]);
      const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(flagsOf(rows.find((row: { id: string }) => row.id === id))).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("is in the flags of simulate_analysis", async () => {
    const { app, create, settled } = await setup("on", answer(zone("medium")));
    try {
      const id = await create("982");
      await settled(id);
      const response = await app.inject({
        method: "POST",
        url: "/mcp",
        headers,
        payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "simulate_analysis", arguments: { id } } },
      });
      const result = JSON.parse(response.json().result.content[0].text);
      expect(result.simulated.flags.map((flag: { code: string }) => flag.code)).toContain("flood_zone");
    } finally {
      await app.close();
    }
  });
});
