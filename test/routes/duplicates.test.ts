import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";

const headers = { authorization: "Bearer test-token" };

describe("linking the same home", () => {
  let app: FastifyInstance;
  let count = 0;

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
  });

  afterEach(async () => {
    for (const row of await list()) await app.inject({ method: "DELETE", url: `/listings/${row.id}`, headers });
    await app.close();
  });

  const body = (over: object = {}) => {
    count += 1;
    return {
      v: 1, source: "manual", externalId: `dup-${count}`, sourceUrl: `https://example.test/duplicate/${count}`,
      title: `Flat ${count}`, offer: "buy", priceEur: 300000, livingAreaM2: 80, rooms: 3, city: "Frankfurt", state: "HE",
      propertyType: "apartment", ...over,
    };
  };
  const save = async (payload: object) => (await app.inject({ method: "POST", url: "/listings", headers, payload })).json();
  const add = async (over: object = {}) => (await save(body(over))).id as string;
  const list = async () => (await app.inject({ method: "GET", url: "/listings", headers })).json() as { id: string; [key: string]: unknown }[];
  const read = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  const link = (id: string, of: unknown) => app.inject({ method: "PUT", url: `/listings/${id}/duplicate`, headers, payload: { of } });
  const dismiss = (id: string, other: unknown) =>
    app.inject({ method: "POST", url: `/listings/${id}/duplicate/dismiss`, headers, payload: { other } });
  const suggested = async (id: string) => ((await read(id)).duplicateCandidates as { id: string }[]).map((found) => found.id);

  it("is behind the guard", async () => {
    for (const request of [
      { method: "PUT" as const, url: "/listings/x/duplicate", payload: { of: null } },
      { method: "POST" as const, url: "/listings/x/duplicate/dismiss", payload: { other: "y" } },
    ]) {
      expect((await app.inject(request)).statusCode).toBe(401);
    }
    const token = app.config.INGEST_TOKEN;
    app.config.INGEST_TOKEN = "";
    expect((await link("x", null)).statusCode).toBe(503);
    expect((await dismiss("x", "y")).statusCode).toBe(503);
    app.config.INGEST_TOKEN = token;
  });

  it("suggests, links and undoes, and keeps both rows", async () => {
    const main = await add();
    const second = await add({ priceEur: 303000 });
    expect(await suggested(main)).toEqual([second]);
    expect((await list())[0]!.duplicateCandidates).toBeNull();

    expect((await link(second, main)).json()).toEqual({ id: second, duplicateOf: main });
    expect((await read(second)).duplicateOf).toBe(main);
    expect((await read(main)).duplicates).toEqual([second]);
    expect(await suggested(main)).toEqual([]);
    expect(await list()).toHaveLength(2);

    expect((await link(second, null)).statusCode).toBe(200);
    expect((await read(main)).duplicates).toEqual([]);
    expect(await suggested(main)).toEqual([second]);
  });

  it("refuses itself, another offer and what it cannot read", async () => {
    const main = await add();
    const second = await add();
    const rental = await add({ offer: "rent", priceEur: 900 });
    expect((await link(main, main)).statusCode).toBe(400);
    expect((await link(main, rental)).statusCode).toBe(400);
    expect((await link(main, 5)).statusCode).toBe(400);
    expect((await link(main, "nothing")).statusCode).toBe(404);
    expect((await link("nothing", main)).statusCode).toBe(404);
    await link(second, main);
    // The linked row stands for its main listing, which is this one.
    expect((await link(main, second)).statusCode).toBe(400);
  });

  it("makes no chains", async () => {
    const [first, second, third, fourth] = [await add(), await add(), await add(), await add()];
    await link(second, first);
    expect((await link(third, second)).json().duplicateOf).toBe(first);
    await link(first, fourth);
    expect((await read(fourth)).duplicates.sort()).toEqual([first, second, third].sort());
    for (const id of [first, second, third]) expect((await read(id)).duplicateOf).toBe(fourth);
  });

  it("remembers a dismissal from either side", async () => {
    const main = await add();
    const second = await add();
    expect((await dismiss(second, main)).statusCode).toBe(200);
    expect((await dismiss(main, second)).statusCode).toBe(200);
    expect(await suggested(main)).toEqual([]);
    expect(await suggested(second)).toEqual([]);
    expect((await dismiss(main, main)).statusCode).toBe(400);
    expect((await dismiss(main, "nothing")).statusCode).toBe(404);
  });

  it("frees the others when the main listing goes, and takes the dismissals with a listing", async () => {
    const main = await add();
    const second = await add();
    const third = await add();
    await link(second, main);
    await dismiss(third, main);
    expect((await app.inject({ method: "DELETE", url: `/listings/${main}`, headers })).statusCode).toBe(200);
    expect((await read(second)).duplicateOf).toBeNull();
    expect(await suggested(second)).toEqual([third]);
    expect(app.db.$client.prepare("SELECT count(*) AS n FROM duplicate_dismissals").get()).toEqual({ n: 0 });
  });

  it("keeps the link on a re-save, which still updates its own row and price history", async () => {
    const main = await add();
    const again = body({ priceEur: 303000 });
    const second = (await save(again)).id as string;
    await link(second, main);
    const resaved = await save({ ...again, priceEur: 295000 });
    expect(resaved).toMatchObject({ id: second, created: false, duplicateOf: main });
    expect((await read(second)).observations.map((item: { priceEur: number }) => item.priceEur).sort()).toEqual([295000, 303000]);
    expect((await read(main)).observations).toHaveLength(1);
  });

  it("counts a linked home once in the medians, and leaves the analysis alone", async () => {
    const rent = (priceEur: number) => ({ offer: "rent", priceEur });
    const flat = await add();
    const cheap = await add(rent(800));
    const dear = await add(rent(1200));
    const copy = await add(rent(1200));
    const before = await read(flat);
    expect(before.rentComparison).toMatchObject({ rentCount: 3, medianColdRentEur: 1200 });

    await link(copy, dear);
    const after = await read(flat);
    expect(after.rentComparison).toMatchObject({ rentCount: 2, medianColdRentEur: 1000 });
    expect(after.analysis).toEqual(before.analysis);
    // The main listing and its copy are not in each other's sample.
    expect((await read(dear)).cohort).toMatchObject({ count: 2, medianEurPerM2: 12.5 });
    expect((await read(copy)).cohort).toMatchObject({ count: 2, medianEurPerM2: 12.5 });
    expect((await read(cheap)).cohort).toMatchObject({ count: 2, medianEurPerM2: 12.5 });
  });
});
