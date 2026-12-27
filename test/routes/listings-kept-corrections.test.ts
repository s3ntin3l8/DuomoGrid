import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };

describe("corrected facts survive a re-save", () => {
  let app: FastifyInstance;
  let next = 0;

  beforeAll(async () => {
    process.env.INGEST_TOKEN = "test-token";
    process.env.FLOOD_LOOKUP = "off";
    process.env.HERITAGE_LOOKUP = "off";
    // Reading a listing with a point asks outside services; none is reached from here.
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllGlobals();
    delete process.env.INGEST_TOKEN;
    delete process.env.FLOOD_LOOKUP;
    delete process.env.HERITAGE_LOOKUP;
  });

  async function setup(extra: object = {}) {
    const externalId = `kept-${++next}`;
    const body = {
      source: "manual",
      sourceUrl: `https://example.test/kept/${externalId}`,
      externalId,
      title: "Home",
      offer: "buy",
      priceEur: 500000,
      livingAreaM2: 82,
      city: "Darmstadt",
      state: "HE",
      propertyType: "apartment",
      ...extra,
    };
    const save = (changes: object = {}, query = "") =>
      app.inject({ method: "POST", url: `/listings${query}`, headers, payload: { ...body, ...changes } });
    const id = (await save()).json().id as string;
    const patch = async (changes: object) => {
      const response = await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: changes });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    const read = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    return { id, save, patch, read };
  }

  it("keeps a corrected area through every kind of save", async () => {
    const { save, patch, read } = await setup();
    expect((await patch({ livingAreaM2: 84 })).corrections).toEqual({ livingAreaM2: { portal: 82 } });

    const again = await save();
    expect(again.json()).toMatchObject({ listing: { livingAreaM2: 84 }, corrections: null });
    expect((await read()).corrections).toEqual({ livingAreaM2: { portal: 82 } });

    await save({ livingAreaM2: 90, priceEur: 480000 });
    const detail = await read();
    expect(detail.listing).toMatchObject({ livingAreaM2: 84, priceEur: 480000 });
    expect(detail.corrections).toEqual({ livingAreaM2: { portal: 90 } });

    await save({ livingAreaM2: null });
    expect((await read()).corrections).toEqual({ livingAreaM2: { portal: 90 } });

    await save({ livingAreaM2: 84 });
    expect((await read()).corrections).toEqual({});
    await save({ livingAreaM2: 95 });
    expect((await read()).listing.livingAreaM2).toBe(95);
  });

  it("lets the portal's value be chosen again", async () => {
    const { save, patch, read } = await setup();
    await patch({ livingAreaM2: 84 });
    await save({ livingAreaM2: 90 });
    expect((await patch({ livingAreaM2: 90 })).corrections).toEqual({});
    await save({ livingAreaM2: 95 });
    expect((await read()).listing.livingAreaM2).toBe(95);
  });

  it("keeps a cleared condo fee, and a price check changes no entry", async () => {
    const { save, patch, read } = await setup({ condoFeeEur: 300 });
    await patch({ condoFeeEur: null });
    await save({ condoFeeEur: 320 });
    await save({ condoFeeEur: 340, priceEur: 450000 }, "?updateOnly=1");
    const detail = await read();
    expect(detail.listing).toMatchObject({ condoFeeEur: null, priceEur: 450000 });
    expect(detail.corrections).toEqual({ condoFeeEur: { portal: 320 } });
  });

  it("does the same for update_listing and hands the corrections to get_listing", async () => {
    const { id, save } = await setup();
    const call = async (name: string, args: object) => {
      const response = await app.inject({
        method: "POST",
        url: "/mcp",
        headers,
        payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { id, ...args } } },
      });
      return JSON.parse(response.json().result.content[0].text);
    };
    await call("update_listing", { livingAreaM2: 84 });
    await save({ livingAreaM2: 90 });
    const detail = await call("get_listing", {});
    expect(detail.listing.livingAreaM2).toBe(84);
    expect(detail.corrections).toEqual({ livingAreaM2: { portal: 90 } });
  });

  it("keeps a point dragged off an exact portal point, and takes it back", async () => {
    const portal = { latitude: 49.87, longitude: 8.65 };
    const { save, patch, read } = await setup(portal);
    await patch({ latitude: 49.88, longitude: 8.66 });
    await save();
    let detail = await read();
    expect(detail.listing).toMatchObject({ latitude: 49.88, longitude: 8.66, locationPrecision: "exact" });
    expect(detail.corrections).toEqual({ point: { portal: { ...portal, locationPrecision: "exact" } } });

    await patch(portal);
    expect((await read()).corrections).toEqual({});
    await save({ latitude: 49.89, longitude: 8.67 });
    detail = await read();
    expect(detail.listing).toMatchObject({ latitude: 49.89, longitude: 8.67 });
  });

  it("restores an approximate point as approximate", async () => {
    const portal = { latitude: 49.87, longitude: 8.65 };
    const { patch } = await setup({ ...portal, locationPrecision: "approximate" });
    await patch({ latitude: 49.88, longitude: 8.66 });
    const back = await patch(portal);
    expect(back.listing.locationPrecision).toBe("approximate");
    expect(back.corrections).toEqual({});
  });

  it("reads and saves past a broken column", async () => {
    const { id, save, read } = await setup();
    app.db.update(listings).set({ correctionsJson: "{broken" }).where(eq(listings.id, id)).run();
    expect((await app.inject({ method: "GET", url: "/listings", headers })).statusCode).toBe(200);
    expect((await save({ livingAreaM2: 90 })).statusCode).toBe(200);
    expect(await read()).toMatchObject({ listing: { livingAreaM2: 90 }, corrections: {} });
  });
});
