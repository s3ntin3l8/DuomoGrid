import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

const headers = { authorization: "Bearer plot-token" };
let app: FastifyInstance;
let previous: string | undefined;

beforeEach(async () => {
  previous = process.env.INGEST_TOKEN;
  process.env.INGEST_TOKEN = "plot-token";
  app = await buildApp();
});

afterEach(async () => {
  await app.close();
  if (previous === undefined) delete process.env.INGEST_TOKEN;
  else process.env.INGEST_TOKEN = previous;
});

describe("GET /listings", () => {
  it("gives a plot no score and a home one", async () => {
    const home = { title: "Home", offer: "buy", priceEur: 300000, city: "Darmstadt", state: "HE", livingAreaM2: 80, propertyType: "apartment" };
    const plot = { title: "Plot", offer: "buy", priceEur: 200000, city: "Darmstadt", state: "HE", plotAreaM2: 500, propertyType: "land" };
    for (const payload of [home, plot]) {
      expect((await app.inject({ method: "POST", url: "/listings", headers, payload })).statusCode).toBe(201);
    }

    const response = await app.inject({ method: "GET", url: "/listings", headers });

    const rows = response.json() as { listing: { title: string }; analysis: { score: number | null; verdict: string } }[];
    const analysisOf = (title: string) => rows.find((row) => row.listing.title === title)!.analysis;
    expect(analysisOf("Plot")).toMatchObject({ score: null, verdict: "not scored" });
    expect(analysisOf("Home").score).toEqual(expect.any(Number));
  });
});
