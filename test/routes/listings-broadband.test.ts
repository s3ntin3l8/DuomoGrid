import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };
const HOST = "https://breitbandatlas-wms.gigabit-grundbuch.online/";
const EXACT = { latitude: 51, longitude: 13 };

const fixture = (name: string) => readFileSync(new URL(`../fixtures/broadband/${name}`, import.meta.url));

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

async function setup(lookup: "on" | "off" = "on", map = "over75.png") {
  process.env.INGEST_TOKEN = "test-token";
  process.env.BROADBAND_LOOKUP = lookup;
  const app = await buildApp();
  const request = vi.fn<typeof fetch>(async (input) => {
    const file = String(input).includes("GetCapabilities") ? "capabilities.xml" : map;
    return new Response(new Uint8Array(fixture(file)));
  });
  // The land value services are asked too; only the Breitbandatlas's requests are counted.
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    if (!input.startsWith(HOST)) throw new Error("not stubbed");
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
      expect(found.broadband.status).not.toBe("pending");
    });
    return found;
  };
  const urls = () => request.mock.calls.map(([input]) => String(input));
  return { app, request, urls, create, detail, patch, stored, settled };
}

const all = (share: string) => ({ fibre: share, "1000": share, "200": share, "100": share, "50": share });

describe("the broadband of a listing", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    process.env.BROADBAND_LOOKUP = "off";
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("asks only for the point, never from the list, and keeps the answer 180 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, urls, create, detail, settled } = await setup();
    try {
      const id = await create("701");
      const listed = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(listed[0].broadband).toBeNull();
      expect(request).not.toHaveBeenCalled();

      const [first, second] = await Promise.all([detail(id), detail(id)]);
      expect([first.broadband.status, second.broadband.status]).toEqual(["pending", "pending"]);
      expect((await settled(id)).broadband).toEqual({
        status: "ready",
        shares: all("over75"),
        dataDate: "06.2026",
        checkedAt: "2026-01-01T00:00:00.000Z",
      });
      // The capabilities and five layers.
      expect(request).toHaveBeenCalledTimes(6);
      for (const [url, init] of request.mock.calls) {
        expect(init).toMatchObject({ redirect: "error" });
        expect(String(url)).not.toMatch(new RegExp(`${id}|701|Invented|immobilienscout`));
      }

      vi.setSystemTime(new Date("2026-06-29T00:00:00.000Z"));
      expect((await detail(id)).broadband.status).toBe("ready");
      expect(request).toHaveBeenCalledTimes(6);
      vi.setSystemTime(new Date("2026-07-01T00:00:00.000Z"));
      expect((await detail(id)).broadband.status).toBe("pending");
      await settled(id);
      // More than a day later, so the capabilities are read again.
      expect(urls().filter((url) => url.includes("GetCapabilities"))).toHaveLength(2);
    } finally {
      await app.close();
    }
  });

  it("reads the capabilities once a day for every listing", async () => {
    const { app, urls, create, settled } = await setup();
    try {
      await settled(await create("702"));
      await settled(await create("703", { latitude: 52, longitude: 13 }));
      expect(urls().filter((url) => url.includes("GetCapabilities"))).toHaveLength(1);
      expect(urls()).toHaveLength(11);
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
      const id = await create("704", point);
      expect((await detail(id)).broadband).toEqual({ status: "needsExactPoint", shares: null, dataDate: null, checkedAt: null });
      expect(request).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it("asks nothing when turned off", async () => {
    const { app, request, create, detail } = await setup("off");
    try {
      const id = await create("705");
      expect((await detail(id)).broadband.status).toBe("off");
      expect(request).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it("empties the answer when the point moves or is cleared", async () => {
    const { app, create, patch, stored, settled } = await setup();
    const empty = { broadbandJson: null, broadbandCheckedAt: null };
    try {
      const id = await create("706");
      await settled(id);
      expect((await patch(id, { notes: "x" })).broadband.status).toBe("ready");
      expect((await patch(id, { latitude: 51.001, longitude: 13 })).broadband).toBeNull();
      expect(stored(id)).toMatchObject(empty);

      await settled(id);
      await create("706", { latitude: 51.001, longitude: 13 });
      expect(stored(id).broadbandJson).not.toBeNull();
      await create("706", { latitude: 51.002, longitude: 13 });
      expect(stored(id)).toMatchObject(empty);

      await settled(id);
      expect((await patch(id, { clearPoint: true })).broadband.status).toBe("needsExactPoint");
      expect(stored(id)).toMatchObject(empty);
    } finally {
      await app.close();
    }
  });

  it("does not store a failure, and holds the point for five minutes unless asked by hand", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00.000Z") });
    const { app, request, create, detail, stored, settled } = await setup("on", "unknown.png");
    try {
      const id = await create("707");
      expect((await settled(id)).broadband).toEqual({ status: "failed", shares: null, dataDate: null, checkedAt: null });
      expect(stored(id).broadbandJson).toBeNull();
      expect(request).toHaveBeenCalledTimes(6);

      vi.setSystemTime(new Date("2026-01-01T00:04:00.000Z"));
      expect((await detail(id)).broadband.status).toBe("failed");
      expect(request).toHaveBeenCalledTimes(6);
      expect((await detail(id, "?retry=lookups")).broadband.status).toBe("pending");
      await settled(id);
      expect(request).toHaveBeenCalledTimes(11);
    } finally {
      await app.close();
    }
  });

  it("gives the capabilities and the maps one deadline together", async () => {
    // Every timeout is ended by hand, so the test does not wait for a real one.
    const timeouts: AbortController[] = [];
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      timeouts.push(controller);
      return controller.signal;
    });
    const { app, request, create, detail, settled } = await setup();
    let answerCapabilities = () => {};
    request.mockImplementation((input, init) => {
      if (String(input).includes("GetCapabilities")) {
        return new Promise((resolve) => {
          answerCapabilities = () => resolve(new Response(new Uint8Array(fixture("capabilities.xml"))));
        });
      }
      // A map that never answers ends only with its signal.
      return new Promise((_resolve, reject) => {
        const signal = init!.signal!;
        const end = () => reject(signal.reason as Error);
        if (signal.aborted) end();
        else signal.addEventListener("abort", end);
      });
    });
    try {
      const id = await create("709");
      timeouts.length = 0;
      expect((await detail(id)).broadband.status).toBe("pending");
      await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
      const startedBeforeTheMaps = [...timeouts];
      answerCapabilities();
      await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(6));
      for (const controller of startedBeforeTheMaps) controller.abort();
      expect((await settled(id)).broadband.status).toBe("failed");
    } finally {
      await app.close();
    }
  });

  it("changes no score, verdict or flag", async () => {
    const { app, create, detail, settled } = await setup();
    try {
      const id = await create("708");
      const judged = ({ analysis, maxOffer }: { analysis: unknown; maxOffer: unknown }) => ({ analysis, maxOffer });
      const before = judged(await detail(id));
      expect(judged(await settled(id))).toEqual(before);
    } finally {
      await app.close();
    }
  });
});
