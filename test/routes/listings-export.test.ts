import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };
const NOW = "2030-03-01T09:00:00.000Z";

function body(title: string) {
  const key = crypto.randomUUID();
  return {
    source: "immowelt",
    externalId: key,
    sourceUrl: `https://www.immowelt.de/expose/${key}`,
    title,
    priceEur: 300000,
    livingAreaM2: 80,
    city: "München",
    postalCode: "80331",
    propertyType: "apartment",
    listingKind: "sale",
    hausgeldEur: 250,
    energyKwh: 100,
  };
}

/** The fields of an RFC 4180 text, record by record. */
function parseCsv(text: string): string[][] {
  const records: string[][] = [[]];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n)/g)) {
    records[records.length - 1].push(quoted?.replaceAll('""', '"') ?? plain);
    if (end === "\r\n") records.push([]);
  }
  return records.slice(0, -1);
}

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  vi.stubEnv("DEMO_NOW", NOW);
  const app = await buildApp();
  const save = async (title: string) =>
    (await app.inject({ method: "POST", url: "/listings", headers, payload: body(title) })).json().id as string;
  const get = (url: string, sent: Record<string, string> = headers) => app.inject({ method: "GET", url, headers: sent });
  return { app, save, get };
}

describe("GET /listings/export", () => {
  clearIngestTokenAfterEach();
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns every listing in both formats, with the list's figures", async () => {
    const { app, save, get } = await setup();
    const formula = await save("=1+1");
    const passed = await save('Flat, "quiet"');
    const offline = await save("Gone");
    const linked = await save("Same again");
    await app.inject({ method: "PATCH", url: `/listings/${passed}`, headers, payload: { status: "pass", passReason: "price" } });
    await app.inject({ method: "PATCH", url: `/listings/${offline}`, headers, payload: { offline: true } });
    await app.inject({ method: "PUT", url: `/listings/${linked}/duplicate`, headers, payload: { of: formula } });
    const list = (await get("/listings")).json() as { id: string; analysis: { score: number; monthlyTotal: number } }[];

    const json = await get("/listings/export?format=json");
    expect(json.statusCode).toBe(200);
    expect(json.headers["content-disposition"]).toBe('attachment; filename="duomogrid-2030-03-01.json"');
    expect(json.json()).toEqual({ exportedAt: NOW, listings: list });
    expect(json.json().listings).toEqual(expect.arrayContaining([expect.objectContaining({ id: linked, duplicateOf: formula })]));

    const csv = await get("/listings/export?format=csv");
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(csv.headers["content-disposition"]).toBe('attachment; filename="duomogrid-2030-03-01.csv"');
    expect(csv.rawPayload.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const [header, ...records] = parseCsv(csv.body.slice(1));
    const rows = records.map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index]])));
    expect(rows.map((row) => row.title).sort()).toEqual(["'=1+1", 'Flat, "quiet"', "Gone", "Same again"].sort());
    const row = (title: string) => rows.find((item) => item.title === title)!;
    const first = list.find((item) => item.id === formula)!;
    expect(first.analysis.score).not.toBeNull();
    expect(first.analysis.monthlyTotal).not.toBeNull();
    expect(row("'=1+1")).toMatchObject({
      score: String(first.analysis.score),
      "monthly total (EUR)": String(first.analysis.monthlyTotal),
      town: "München",
    });
    expect(row('Flat, "quiet"')).toMatchObject({ status: "pass", "pass reason": "price" });
    expect(row("Gone")["offline since"]).toBe("2030-03-01");
    expect(row("Same again")["duplicate of"]).toBe("'=1+1");
    await app.close();
  });

  it("refuses an unknown or missing format", async () => {
    const { app, get } = await setup();
    for (const url of ["/listings/export", "/listings/export?format=xlsx", "/listings/export?format=csv&format=json"]) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(400);
      expect(response.headers["content-disposition"], url).toBeUndefined();
    }
    await app.close();
  });

  it("is behind the ingest guard", async () => {
    const { app, get } = await setup();
    for (const url of ["/listings/export?format=csv", "/listings/export?format=json", "/%6Cistings/export?format=csv"]) {
      expect((await get(url, {})).statusCode, url).toBe(401);
      expect((await get(url, { authorization: "Bearer nope" })).statusCode, url).toBe(401);
    }
    app.config.INGEST_TOKEN = "";
    expect((await get("/listings/export?format=csv")).statusCode).toBe(503);
    await app.close();
  });
});
