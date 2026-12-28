import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { answer, layer, NOTHING } from "../helpers/heritage.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

function payload(externalId: string, fields: object) {
  return {
    v: 1,
    source: "immobilienscout24",
    sourceUrl: `https://www.immobilienscout24.de/expose/${externalId}`,
    externalId,
    title: "Invented apartment",
    priceEur: 400000,
    livingAreaM2: 80,
    city: "Munich",
    state: "BY",
    propertyType: "apartment",
    listingKind: "sale",
    latitude: 48,
    longitude: 11,
    ...fields,
  };
}

const SITE = answer(layer("bodendenkmalO", { aktennummer: "D-0-0000-0001" }));
const FOUND = [{ kind: "site", id: "D-0-0000-0001", name: null, address: null }];

async function setup(lookup: "on" | "off" = "on", body = SITE) {
  process.env.INGEST_TOKEN = "test-token";
  process.env.HERITAGE_LOOKUP = lookup;
  const app = await buildApp();
  const request = vi.fn<typeof fetch>(async () => new Response(body));
  // The land value services are asked too; only the heritage map's requests are counted.
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    if (!input.startsWith("https://geoservices.bayern.de/od/wms/gdi/v1/denkmal")) throw new Error("not stubbed");
    return request(input, init);
  });
  const create = async (externalId: string, fields: object = {}) =>
    (await app.inject({ method: "POST", url: "/listings", headers, payload: payload(externalId, fields) })).json().id as string;
  const detail = async (id: string, query = "") => (await app.inject({ method: "GET", url: `/listings/${id}${query}`, headers })).json();
  const patch = async (id: string, change: object) =>
    (await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: change })).json();
  const stored = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
  /** The lookup runs after the answer, so wait until the detail no longer says pending. */
  const settled = async (id: string) => {
    let found = await detail(id);
    await vi.waitFor(async () => {
      found = await detail(id);
      expect(found.heritage.status).not.toBe("pending");
    });
    return found;
  };
  return { app, request, create, detail, patch, stored, settled };
}

describe("the heritage protection of a listing", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    process.env.HERITAGE_LOOKUP = "off";
    vi.useRealTimers();
  });

  it("asks once for two quick detail requests, never from the list, and keeps the answer 180 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, create, detail, settled } = await setup();
    try {
      const id = await create("911");
      const listed = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(listed[0].heritage).toBeNull();
      expect(request).not.toHaveBeenCalled();

      const [first, second] = await Promise.all([detail(id), detail(id)]);
      expect([first.heritage.status, second.heritage.status]).toEqual(["pending", "pending"]);
      expect((await settled(id)).heritage).toEqual({ status: "ready", items: FOUND, checkedAt: "2026-01-01T00:00:00.000Z" });
      expect(request).toHaveBeenCalledTimes(1);
      expect(request.mock.calls[0][1]).toMatchObject({ redirect: "error" });

      vi.setSystemTime(new Date("2026-06-29T00:00:00.000Z"));
      expect((await detail(id)).heritage.status).toBe("ready");
      vi.setSystemTime(new Date("2026-07-01T00:00:00.000Z"));
      expect((await detail(id)).heritage.status).toBe("pending");
      await settled(id);
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it.each([
    ["a listing in Berlin", { state: "BE", city: "Berlin" }, "on", "notCovered", "921"],
    ["another property type", { propertyType: "other" }, "on", "notCovered", "922"],
    ["an approximate point", { locationPrecision: "approximate" }, "on", "needsExactPoint", "923"],
    ["no point", { latitude: undefined, longitude: undefined }, "on", "needsExactPoint", "924"],
    ["the lookup turned off", {}, "off", "off", "925"],
  ] as const)("asks nothing for %s", async (_name, fields, lookup, status, externalId) => {
    const { app, request, create, detail } = await setup(lookup);
    try {
      const id = await create(externalId, fields);
      expect((await detail(id)).heritage).toEqual({ status, items: [], checkedAt: null });
      expect(request).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it("takes the state from the postal code when the listing names none", async () => {
    const { app, create, settled } = await setup();
    try {
      const id = await create("913", { state: undefined, postalCode: "80331" });
      expect((await settled(id)).heritage.status).toBe("ready");
    } finally {
      await app.close();
    }
  });

  it("asks again about a moved point, and a write or a cleared point empties the columns", async () => {
    const { app, request, create, patch, stored, settled } = await setup();
    try {
      const id = await create("914");
      await settled(id);
      expect((await patch(id, { notes: "x" })).heritage.status).toBe("ready");
      expect((await patch(id, { latitude: 48.001, longitude: 11 })).heritage).toBeNull();
      expect(stored(id)).toMatchObject({ heritageJson: null, heritageCheckedAt: null });
      await settled(id);
      expect(request).toHaveBeenCalledTimes(2);

      await create("914", { latitude: 48.001 });
      expect(stored(id).heritageJson).not.toBeNull();
      await create("914", { latitude: 48.002 });
      expect(stored(id)).toMatchObject({ heritageJson: null, heritageCheckedAt: null });

      await settled(id);
      expect((await patch(id, { clearPoint: true })).heritage.status).toBe("needsExactPoint");
      expect(stored(id).heritageJson).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("does not store a failure, and holds the point for five minutes unless asked by hand", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, create, detail, stored, settled } = await setup("on", "<html></html>");
    try {
      const id = await create("915");
      expect((await settled(id)).heritage).toEqual({ status: "failed", items: [], checkedAt: null });
      expect(stored(id).heritageJson).toBeNull();
      vi.setSystemTime(new Date("2026-01-01T00:04:00.000Z"));
      expect((await detail(id)).heritage.status).toBe("failed");
      expect(request).toHaveBeenCalledTimes(1);
      expect((await detail(id, "?retry=lookups")).heritage.status).toBe("pending");
      await settled(id);
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it("changes no score, verdict or other flag than heritage_protected, whatever the answer", async () => {
    const { app, create, detail } = await setup("on", NOTHING);
    try {
      const id = await create("916");
      const judged = async () => {
        const { analysis, maxOffer } = await detail(id);
        const flags = analysis.flags.filter((flag: { code: string }) => flag.code !== "heritage_protected");
        return { analysis: { ...analysis, flags }, maxOffer };
      };
      const before = await judged();
      const item = (kind: string) => ({ kind, id: "D-1", name: null, address: null });
      for (const items of [[], [item("building")], [item("group")], [item("site")], [item("building"), item("group"), item("site")]]) {
        app.db
          .update(listings)
          .set({ heritageJson: JSON.stringify(items), heritageCheckedAt: new Date().toISOString() })
          .where(eq(listings.id, id))
          .run();
        expect((await detail(id)).heritage).toMatchObject({ status: "ready", items });
        expect(await judged()).toEqual(before);
      }
    } finally {
      await app.close();
    }
  });
});

describe("the heritage_protected flag", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    process.env.HERITAGE_LOOKUP = "off";
    vi.useRealTimers();
  });

  const flagsOf = (row: { analysis: { flags: { code: string; severity: string }[] } }) =>
    row.analysis.flags.filter((flag) => flag.code === "heritage_protected").map((flag) => flag.severity);

  it("comes from the cached answer, in the list and the detail, and the list asks nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, create, detail, patch, settled } = await setup("on", answer(layer("einzeldenkmalO", { aktennummer: "D-0-0000-0002" })));
    const list = async (id: string) =>
      (await app.inject({ method: "GET", url: "/listings", headers })).json().find((row: { id: string }) => row.id === id);
    try {
      const id = await create("981");
      const before = await list(id);
      expect(flagsOf(before)).toEqual([]);
      expect(request).not.toHaveBeenCalled();

      const found = await settled(id);
      expect(flagsOf(found)).toEqual(["warn"]);
      expect(found.analysisInputs.market.heritage).toEqual(["building"]);
      expect(found.analysis.score).toBe(before.analysis.score);
      expect(flagsOf(await list(id))).toEqual(["warn"]);
      expect(request).toHaveBeenCalledTimes(1);

      // An old answer still flags, and the list does not ask again.
      vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));
      expect(flagsOf(await list(id))).toEqual(["warn"]);
      expect(request).toHaveBeenCalledTimes(1);

      // Switched off, the cached answer is not read.
      app.config.HERITAGE_LOOKUP = "off";
      expect(flagsOf(await list(id))).toEqual([]);
      expect(flagsOf(await detail(id))).toEqual([]);
      app.config.HERITAGE_LOOKUP = "on";

      // A moved point empties the cache, and the flag goes with it.
      await patch(id, { latitude: 49, longitude: 12 });
      expect(flagsOf(await list(id))).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("is not raised by a cached answer of no protection", async () => {
    const { app, create, detail } = await setup("on", answer());
    try {
      const id = await create("983");
      app.db.update(listings).set({ heritageJson: "[]", heritageCheckedAt: new Date().toISOString() }).where(eq(listings.id, id)).run();
      const found = await detail(id);
      expect(found.heritage).toMatchObject({ status: "ready", items: [] });
      expect(flagsOf(found)).toEqual([]);
      const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(flagsOf(rows.find((row: { id: string }) => row.id === id))).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("is in the flags of simulate_analysis", async () => {
    const { app, create, settled } = await setup("on", answer(layer("einzeldenkmalO", { aktennummer: "D-0-0000-0002" })));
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
      expect(result.simulated.flags.map((flag: { code: string }) => flag.code)).toContain("heritage_protected");
    } finally {
      await app.close();
    }
  });
});
