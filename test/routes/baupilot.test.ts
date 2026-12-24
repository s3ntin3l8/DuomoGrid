import fs from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { buildApp } from "../../src/app.js";

type ExtractGlobals = typeof globalThis & {
  duomoExtract: (doc: unknown, href: string) => { ok: true; listing: Record<string, unknown> };
};

describe("saving a baupilot.com plot", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  const headers = { authorization: "Bearer test-token" };

  beforeAll(async () => {
    await import("../../extension/extract.js");
  });

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
  });

  it("creates one row and then updates it, with the Baden-Württemberg transfer tax", async () => {
    const html = fs.readFileSync(new URL("../extension/fixtures/synthetic-baupilot.html", import.meta.url), "utf8");
    const href = "https://www.baupilot.com/beispieldorf/am-musterhang/bauplatz-testweg-haus-nr-07";
    const { listing } = (globalThis as ExtractGlobals).duomoExtract(new JSDOM(html).window.document, href);

    const first = await app.inject({ method: "POST", url: "/listings", headers, payload: listing });
    expect(first.statusCode).toBe(201);
    const second = await app.inject({ method: "POST", url: "/listings", headers, payload: listing });
    expect(second.statusCode).toBe(200);

    const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json();
    expect(rows).toHaveLength(1);
    expect(rows[0].listing).toMatchObject({ source: "baupilot", propertyType: "land" });
    expect(rows[0].analysis.transferTaxPercent).toBe(5);
  });
});
