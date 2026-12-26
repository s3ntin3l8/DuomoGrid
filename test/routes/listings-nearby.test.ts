import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const URL_ = "https://overpass.test/api/interpreter";
const ANSWER = fs.readFileSync("test/fixtures/overpass.json", "utf8");
const headers = { authorization: "Bearer test-token" };

function payload(externalId: string, point = true) {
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
    ...(point ? { latitude: 48, longitude: 11 } : {}),
  };
}

async function setup(url = URL_) {
  process.env.INGEST_TOKEN = "test-token";
  process.env.OVERPASS_URL = url;
  const app = await buildApp();
  const request = vi.fn<typeof fetch>(async () => new Response(ANSWER));
  vi.stubGlobal("fetch", request);
  const create = async (externalId: string, point = true) =>
    (await app.inject({ method: "POST", url: "/listings", headers, payload: payload(externalId, point) })).json().id as string;
  const detail = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  const stored = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0].nearbyJson;
  /** The lookup runs after the answer, so wait until the detail no longer says pending. */
  const settled = async (id: string) => {
    let body = await detail(id);
    await vi.waitFor(async () => {
      body = await detail(id);
      expect(body.nearby.status).not.toBe("pending");
    });
    return body;
  };
  return { app, request, create, detail, stored, settled };
}

describe("places near a listing", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    process.env.OVERPASS_URL = "";
    vi.useRealTimers();
  });

  it("answers pending, asks once for two quick requests, then serves the cache", async () => {
    const { app, request, create, detail, settled } = await setup();
    try {
      const id = await create("801");
      const listed = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(listed[0].nearby).toBeNull();
      expect(request).not.toHaveBeenCalled();

      const [first, second] = await Promise.all([detail(id), detail(id)]);
      expect([first.nearby.status, second.nearby.status]).toEqual(["pending", "pending"]);
      const ready = await settled(id);
      expect(ready.nearby.status).toBe("ready");
      expect(ready.nearby.categories[0]).toMatchObject({ key: "supermarket", radiusM: 2000, places: [{ metres: 111 }, {}, {}] });
      expect(ready.nearby.categories[1]).toMatchObject({ key: "bakery", places: [] });
      expect(request).toHaveBeenCalledTimes(1);

      const [url, init] = request.mock.calls[0];
      expect(url).toBe(URL_);
      expect(init).toMatchObject({ method: "POST", redirect: "error", headers: { "user-agent": "DuomoGrid" } });
      expect((init?.body as URLSearchParams).get("data")).toContain("around:2000,48.000000,11.000000");

      // A re-save keeps the cache.
      await create("801");
      expect((await detail(id)).nearby.status).toBe("ready");
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it("looks up again when the cache cannot be read", async () => {
    const { app, request, create, settled } = await setup();
    try {
      const id = await create("809");
      app.db.update(listings).set({ nearbyJson: "{broken" }).where(eq(listings.id, id)).run();
      expect((await settled(id)).nearby.status).toBe("ready");
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it("asks again when the point moved, and never from a write", async () => {
    const { app, request, create, settled } = await setup();
    try {
      const id = await create("802");
      await settled(id);
      const patch = async (body: object) => (await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: body })).json();
      expect((await patch({ notes: "x" })).nearby.status).toBe("ready");
      expect((await patch({ latitude: 48.001, longitude: 11 })).nearby).toBeNull();
      expect(request).toHaveBeenCalledTimes(1);
      expect((await settled(id)).nearby.status).toBe("ready");
      expect(request).toHaveBeenCalledTimes(2);
      expect((await patch({ clearPoint: true })).nearby).toBeNull();
    } finally {
      await app.close();
    }
  });

  it.each([
    ["a 429", () => Promise.resolve(new Response("slow down", { status: 429 }))],
    ["a timeout", () => Promise.reject(new DOMException("timed out", "TimeoutError"))],
    ["a remark in a 200", () => Promise.resolve(new Response('{"elements":[],"remark":"runtime error"}'))],
    ["an oversized answer", () => Promise.resolve(new Response(" ".repeat(5 * 1024 * 1024 + 1)))],
  ])("keeps older data after %s and waits five minutes", async (name, failure) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { app, request, create, stored, settled } = await setup();
    try {
      // One database serves the whole file, so each case saves its own listing.
      const id = await create(`803-${name}`);
      await settled(id);
      const before = stored(id);

      vi.setSystemTime(Date.now() + 91 * 24 * 60 * 60 * 1000);
      request.mockImplementation(failure);
      const failed = await settled(id);
      expect(failed.nearby.status).toBe("failed");
      expect(failed.nearby.categories[0].places).toHaveLength(3);
      expect(stored(id)).toBe(before);
      await settled(id);
      expect(request).toHaveBeenCalledTimes(2);

      vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);
      request.mockImplementation(async () => new Response(ANSWER));
      expect((await settled(id)).nearby.status).toBe("ready");
      expect(request).toHaveBeenCalledTimes(3);
    } finally {
      await app.close();
    }
  });

  it("looks a failed point up again at once when the retry is asked for", async () => {
    const { app, request, create, settled } = await setup();
    try {
      request.mockImplementation(async () => new Response("busy", { status: 504 }));
      const id = await create("810");
      expect((await settled(id)).nearby.status).toBe("failed");
      request.mockImplementation(async () => new Response(ANSWER));
      const retried = (await app.inject({ method: "GET", url: `/listings/${id}?retry=lookups`, headers })).json();
      expect(retried.nearby.status).toBe("pending");
      expect((await settled(id)).nearby.status).toBe("ready");
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it("stores nothing after a first failure", async () => {
    const { app, request, create, stored, settled } = await setup();
    try {
      request.mockImplementation(async () => new Response("busy", { status: 504 }));
      const id = await create("804");
      expect((await settled(id)).nearby).toEqual({ status: "failed", fetchedAt: null, categories: null });
      expect(stored(id)).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("runs one request at a time across listings", async () => {
    const { app, request, create, detail, settled } = await setup();
    try {
      const first = await create("805");
      const second = await create("806");
      await app.inject({ method: "PATCH", url: `/listings/${second}`, headers, payload: { latitude: 48.2, longitude: 11 } });
      let open = 0;
      let most = 0;
      request.mockImplementation(async () => {
        most = Math.max(most, ++open);
        await new Promise((resolve) => setTimeout(resolve, 20));
        open--;
        return new Response(ANSWER);
      });
      await Promise.all([detail(first), detail(second)]);
      await settled(second);
      expect(request).toHaveBeenCalledTimes(2);
      expect(most).toBe(1);
    } finally {
      await app.close();
    }
  });

  it("skips a queued lookup for a point the listing has already left", async () => {
    const { app, request, create, detail, settled } = await setup();
    try {
      const id = await create("809");
      const move = (latitude: number) => app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { latitude, longitude: 11 } });
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      request.mockImplementationOnce(async () => {
        await held;
        return new Response(ANSWER);
      });
      await move(48.31);
      await detail(id);
      await move(48.32);
      await detail(id);
      await move(48.33);
      await detail(id);
      release();
      await settled(id);
      const asked = request.mock.calls.map(([, init]) => (init?.body as URLSearchParams).get("data"));
      expect(asked).toHaveLength(2);
      expect(asked[1]).toContain("48.330000");
    } finally {
      await app.close();
    }
  });

  it("asks nobody without a point", async () => {
    const { app, request, create, detail } = await setup();
    try {
      const id = await create("807", false);
      expect((await detail(id)).nearby).toBeNull();
      expect(request).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it("is off with an empty OVERPASS_URL", async () => {
    const { app, request, create, detail } = await setup("");
    try {
      const id = await create("808");
      expect((await detail(id)).nearby).toEqual({ status: "off", fetchedAt: null, categories: null });
      expect(request).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
});
