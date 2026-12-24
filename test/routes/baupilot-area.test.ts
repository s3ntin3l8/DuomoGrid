import fs from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { buildApp } from "../../src/app.js";

type Listing = Record<string, unknown>;
type ExtractGlobals = typeof globalThis & {
  duomoExtract: (doc: unknown, href: string) => { ok: true; listing: Listing };
  duomoExtractArea: (doc: unknown, href: string) => { ok: true; listings: Listing[] };
};

const AREA = "https://www.baupilot.com/beispieldorf/am-musterhang";
const PLOT = `${AREA}/bauplatz-testweg-haus-nr-07`;

function page(name: string, edit: (html: string) => string = (html) => html) {
  return new JSDOM(edit(fs.readFileSync(new URL(`../extension/fixtures/${name}`, import.meta.url), "utf8"))).window.document;
}

describe("saving a baupilot.com area and then a plot of it", () => {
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

  it("keeps one row and what the plot page stored", async () => {
    const reader = globalThis as ExtractGlobals;
    // A private seller, so the area save states no commission and must not replace the stored one.
    const area = page("synthetic-baupilot-area.html", (html) => html.replace("Gemeinde Beispieldorf", "Privat"));
    const [fromArea] = reader.duomoExtractArea(area, AREA).listings;
    expect(fromArea).not.toHaveProperty("provisionPercent");
    const fromPlot = { ...reader.duomoExtract(page("synthetic-baupilot.html"), PLOT).listing, leasehold: true, provisionPercent: 3.57 };
    const save = (payload: Listing) => app.inject({ method: "POST", url: "/listings", headers, payload });
    const stored = async () => {
      const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(rows).toHaveLength(1);
      return (await app.inject({ method: "GET", url: `/listings/${rows[0].id}`, headers })).json().listing;
    };

    expect((await save(fromArea)).statusCode).toBe(201);
    expect((await save(fromPlot)).statusCode).toBe(200);
    const rich = await stored();
    expect(rich.description.object).toContain("ebener Bauplatz");
    expect(rich.commissionPercent).toBe(3.57);

    expect((await save(fromArea)).statusCode).toBe(200);
    const after = await stored();
    for (const key of ["description", "details", "snippet", "leasehold", "commissionPercent"]) {
      expect(after[key]).toEqual(rich[key]);
    }
    expect(after).toMatchObject({ leasehold: true, latitude: 48.5465503820564 });
  });
});
