import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";

let app: FastifyInstance;
const headers = { authorization: "Bearer test-token" };

beforeEach(async () => {
  process.env.INGEST_TOKEN = "test-token";
  app = await buildApp();
});

afterEach(async () => {
  await app.close();
  delete process.env.INGEST_TOKEN;
});

describe("GET /listings createdAt", () => {
  it("says when the listing was first saved and keeps it on a re-save", async () => {
    const payload = { source: "manual", sourceUrl: "https://example.test/created-at", title: "Home", priceEur: 300000 };
    await app.inject({ method: "POST", url: "/listings", headers, payload });
    const read = async () => (await app.inject({ method: "GET", url: "/listings", headers })).json()[0];
    const first = await read();
    expect(Number.isNaN(Date.parse(first.createdAt))).toBe(false);
    await app.inject({ method: "POST", url: "/listings", headers, payload: { ...payload, priceEur: 290000 } });
    expect((await read()).createdAt).toBe(first.createdAt);
  });
});
