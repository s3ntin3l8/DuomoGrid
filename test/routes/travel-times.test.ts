import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings, observations, settings, travelTimes } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };
const KEY = "invented-ors-key";
const work = { name: "Work", latitude: 48.3, longitude: 10.9 };
const gym = { name: "Gym", latitude: 48.4, longitude: 10.8 };

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
let logged: string;
let answer: (url: string, body: { locations: number[][] }, signal: AbortSignal) => Response | Promise<Response>;
let request: ReturnType<typeof vi.fn<typeof fetch>>;

/** Ends the client's 10 second timeout at once; any other duration never fires, so the request would hang. */
function expireTimeout() {
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
    ms === 10_000 ? AbortSignal.abort(new DOMException("timed out", "TimeoutError")) : new AbortController().signal,
  );
}

/** A service that never answers: only the request's own signal ends it. */
const silent = (_url: string, _body: unknown, signal: AbortSignal) =>
  new Promise<Response>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason));
  });

/** 600 seconds for the first place, no route to any other. */
const ok = (_url: string, body: { locations: number[][] }) =>
  new Response(JSON.stringify({ durations: [body.locations.slice(1).map((_, index) => (index === 0 ? 600 : null))] }));

async function start(key = KEY) {
  process.env.ORS_API_KEY = key;
  app = await buildApp();
  app.db.delete(travelTimes).run();
  app.db.delete(observations).run();
  app.db.delete(listings).run();
  app.db.delete(settings).where(eq(settings.key, "places")).run();
  logged = "";
  const capture = (...args: unknown[]) => {
    logged += JSON.stringify(args);
  };
  vi.spyOn(app.log, "warn").mockImplementation(capture);
  answer = ok;
  request = vi.fn<typeof fetch>(async (input, init) => answer(String(input), JSON.parse(String(init?.body)), init!.signal!));
  vi.stubGlobal("fetch", request);
}

beforeEach(async () => {
  process.env.INGEST_TOKEN = "test-token";
  await start();
});

afterEach(async () => {
  await app.close();
  delete process.env.INGEST_TOKEN;
  process.env.ORS_API_KEY = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const put = async (places: unknown) =>
  (await app.inject({ method: "PUT", url: "/places", headers, payload: { places } })).json().places as { id: string }[];

async function save(extra: Record<string, unknown> = { latitude: 48.1, longitude: 11.5 }) {
  const payload = { source: "manual", sourceUrl: "https://example.test/901", externalId: "901", title: "Invented", listingKind: "sale", priceEur: 100000, state: "HH", ...extra };
  return (await app.inject({ method: "POST", url: "/listings", headers, payload })).json().id as string;
}

const detail = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
const listed = async () => (await app.inject({ method: "GET", url: "/listings", headers })).json();

/** The read runs after the answer, so wait until the detail no longer says pending. */
async function settled(id: string) {
  let body = await detail(id);
  await vi.waitFor(async () => {
    body = await detail(id);
    expect(body.travelTimes.status).not.toBe("pending");
  });
  return body.travelTimes;
}

const stored = () => app.db.select().from(travelTimes).all();
const age = () => app.db.update(travelTimes).set({ fetchedAt: "2000-01-01T00:00:00.000Z" }).run();

describe("travel times", () => {
  it("answers pending, reads each mode once and keeps no route as null", async () => {
    const [first, second] = await put([work, gym]);
    const id = await save();
    expect((await detail(id)).travelTimes).toEqual({ status: "pending", items: [] });
    const times = await settled(id);
    expect(times.status).toBe("ready");
    expect(times.items).toHaveLength(6);
    expect(times.items).toEqual(
      expect.arrayContaining([
        { placeId: first.id, mode: "car", seconds: 600 },
        { placeId: second.id, mode: "foot", seconds: null },
      ]),
    );
    expect(request.mock.calls.map(([url]) => String(url).split("/").at(-1)).sort()).toEqual(["cycling-regular", "driving-car", "foot-walking"]);
    expect((await listed()).find((row: { id: string }) => row.id === id).travelTimes).toEqual(times);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("never calls the service from the list", async () => {
    await put([work]);
    const id = await save();
    const rows = await listed();
    expect(rows.find((row: { id: string }) => row.id === id).travelTimes).toEqual({ status: "pending", items: [] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(request).not.toHaveBeenCalled();
  });

  it("asks nothing for a listing without a point or a household without places", async () => {
    const id = await save({});
    await put([work]);
    expect((await detail(id)).travelTimes).toEqual({ status: "ready", items: [] });
    await put([]);
    await save();
    expect((await detail(id)).travelTimes).toEqual({ status: "ready", items: [] });
    expect(request).not.toHaveBeenCalled();
  });

  it("is off without a key, and asks nothing", async () => {
    await app.close();
    await start("");
    await put([work]);
    const id = await save();
    expect((await detail(id)).travelTimes).toEqual({ status: "off", items: [] });
    expect((await listed())[0].travelTimes).toEqual({ status: "off", items: [] });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ["a 429", () => {}, () => new Response("", { status: 429 })],
    ["a timeout", expireTimeout, silent],
  ])("leaves cached values in place on %s and waits before asking again", async (_name, arrange, failure) => {
    await put([work]);
    const id = await save();
    await detail(id);
    const before = (await settled(id)).items;
    age();
    const rows = stored();
    arrange();
    answer = failure;
    const times = await settled(id);
    expect(times).toEqual({ status: "failed", items: before });
    expect(stored()).toEqual(rows);
    expect(request).toHaveBeenCalledTimes(6);
    await detail(id);
    expect(request).toHaveBeenCalledTimes(6);

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1);
    vi.restoreAllMocks();
    answer = ok;
    expect((await settled(id)).status).toBe("ready");
    expect(request).toHaveBeenCalledTimes(9);
    expect(logged).toContain("Travel time lookup failed");
    expect(logged).not.toContain(KEY);
  });

  it("asks again at once when the retry is asked for", async () => {
    await put([work]);
    const id = await save();
    answer = () => new Response("", { status: 429 });
    await detail(id);
    expect((await settled(id)).status).toBe("failed");
    answer = ok;
    const retried = (await app.inject({ method: "GET", url: `/listings/${id}?retry=lookups`, headers })).json();
    expect(retried.travelTimes.status).toBe("pending");
    expect((await settled(id)).status).toBe("ready");
    expect(request).toHaveBeenCalledTimes(6);
  });

  it("asks again for a moved listing or place, and not for an unchanged one", async () => {
    const [place] = await put([work]);
    const id = await save();
    await detail(id);
    await settled(id);
    await save();
    await put([{ id: place.id, ...work, name: "Office" }]);
    await detail(id);
    expect(request).toHaveBeenCalledTimes(3);

    const moved = (await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { latitude: 48.2, longitude: 11.5 } })).json();
    // A write does not ask; `null` tells the desk to read the listing.
    expect(moved.travelTimes).toBeNull();
    expect(request).toHaveBeenCalledTimes(3);
    expect((await detail(id)).travelTimes).toEqual({ status: "pending", items: [] });
    await settled(id);
    expect(request).toHaveBeenCalledTimes(6);

    await put([{ id: place.id, ...work, latitude: 48.31 }]);
    expect((await detail(id)).travelTimes.items).toEqual([]);
    await settled(id);
    expect(request).toHaveBeenCalledTimes(9);
  });

  it("reads again after 90 days", async () => {
    await put([work]);
    const id = await save();
    await detail(id);
    await settled(id);
    age();
    // The old values stay on show while the new ones are read.
    const times = (await detail(id)).travelTimes;
    expect(times.status).toBe("pending");
    expect(times.items).toHaveLength(3);
    await settled(id);
    expect(request).toHaveBeenCalledTimes(6);
  });

  it("removes the rows with the place and with the listing", async () => {
    const [first, second] = await put([work, gym]);
    const id = await save();
    await detail(id);
    await settled(id);
    expect(stored()).toHaveLength(6);
    await put([{ ...work, id: first.id }]);
    expect(stored().map((row) => row.placeId)).not.toContain(second.id);
    expect(stored()).toHaveLength(3);
    await app.inject({ method: "DELETE", url: `/listings/${id}`, headers });
    expect(stored()).toEqual([]);
  });

  it("stores nothing for a listing removed while the answer was under way", async () => {
    await put([work]);
    const id = await save();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    answer = async (url, body) => {
      await held;
      return ok(url, body);
    };
    await detail(id);
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    await app.inject({ method: "DELETE", url: `/listings/${id}`, headers });
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stored()).toEqual([]);
  });

  it("never puts the key in a response", async () => {
    await put([work]);
    const id = await save();
    await detail(id);
    await settled(id);
    const all = [await detail(id), await listed()];
    expect(JSON.stringify(all)).not.toContain(KEY);
  });
});
