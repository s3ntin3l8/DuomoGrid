import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

type Listing = Record<string, unknown>;
type Area = { ok: true; title: string; listings: Listing[]; skipped: number } | { ok: false; reason: string };
type ExtractGlobals = typeof globalThis & { duomoExtractArea: (doc: unknown, href: string) => Area };

const HREF = "https://www.baupilot.com/beispieldorf/am-musterhang";
const fixture = fs.readFileSync(new URL("./fixtures/synthetic-baupilot-area.html", import.meta.url), "utf8");

function read(html = fixture, href = HREF): Area {
  return (globalThis as ExtractGlobals).duomoExtractArea(new JSDOM(html).window.document, href);
}

function found(html = fixture, href = HREF) {
  const result = read(html, href);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

describe("read a baupilot.com development area", () => {
  beforeAll(async () => {
    await import("../../extension/extract.js");
  });

  it("returns the available plots with a link below the area, and counts the others", () => {
    const area = found();
    expect(area.title).toBe("Baugebiet '„Am Musterhang“'");
    expect(area.skipped).toBe(2);
    expect(area.listings.map((plot) => [plot.externalId, plot.priceEur, plot.plotAreaM2])).toEqual([
      ["GR99001", 102315, 499],
      ["GR99004", 215660, 1052],
      ["GR99005", 93620, 452],
    ]);
    expect(area.listings[0]).toMatchObject({
      source: "baupilot",
      sourceUrl: `${HREF}/bauplatz-testweg-haus-nr-07`,
      title: "Bauplatz Testweg Haus-Nr. 07 - Baugebiet '„Am Musterhang“'",
      listingKind: "sale",
      propertyType: "land",
      postalCode: "89999",
      city: "Beispieldorf",
      state: "Baden-Württemberg",
      provisionPercent: 0,
    });
  });

  it("takes each point from the marker with the plot's number, never from the order or the map centre", () => {
    const [first, second, third] = found().listings;
    expect(first).toMatchObject({ latitude: 48.5465503820564, longitude: 10.026077546340524, locationPrecision: "exact" });
    expect(second).toMatchObject({ latitude: 48.5470000000001, longitude: 10.0270000000001 });
    expect(third).toMatchObject({ latitude: null, longitude: null, locationPrecision: null });
  });

  it("leaves out what only a plot page states, and no contact name", () => {
    for (const plot of found().listings) {
      for (const key of ["description", "details", "images", "snippet", "leasehold", "monument", "rentedOut"]) {
        expect(plot).not.toHaveProperty(key);
      }
    }
    expect(JSON.stringify(found())).not.toContain("Max Muster");
  });

  it("leaves the commission of a private seller out", () => {
    const [plot] = found(fixture.replace("Gemeinde Beispieldorf", "Privat")).listings;
    expect(plot).not.toHaveProperty("provisionPercent");
  });

  it("drops a link outside the area", () => {
    const html = fixture.replace(`${HREF}/bauplatz-testweg-haus-nr-07`, "https://www.baupilot.com/beispieldorf/anderes-gebiet/x");
    expect(found(html).listings.map((plot) => plot.externalId)).toEqual(["GR99004", "GR99005"]);
  });

  it.each([
    ["a plot page", `${HREF}/bauplatz-testweg-haus-nr-07`],
    ["a town page", "https://www.baupilot.com/beispieldorf"],
    ["another site", "https://www.anderswo.example/beispieldorf/am-musterhang"],
  ])("refuses %s", (_name, href) => {
    expect(read(fixture, href).ok).toBe(false);
  });

  it("refuses a page without plots", () => {
    expect(read("<html><body><h1>Region</h1></body></html>")).toEqual({ ok: false, reason: "No plots found on this page." });
  });
});
