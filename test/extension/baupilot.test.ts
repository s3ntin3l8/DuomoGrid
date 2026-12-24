import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

type Result = { ok: true; listing: Record<string, unknown> } | { ok: false; reason: string };
type ExtractGlobals = typeof globalThis & { duomoExtract: (doc: unknown, href: string) => Result };

const HREF = "https://www.baupilot.com/beispieldorf/am-musterhang/bauplatz-testweg-haus-nr-07";
const REFUSAL =
  "Open a single building plot on baupilot.com. The browser extension can save all available plots of a development area.";
const fixture = fs.readFileSync(new URL("./fixtures/synthetic-baupilot.html", import.meta.url), "utf8");

function extract(html: string, href = HREF): Result {
  return (globalThis as ExtractGlobals).duomoExtract(new JSDOM(html).window.document, href);
}

function listing(html: string, href = HREF): Record<string, unknown> {
  const result = extract(html, href);
  if (!result.ok) throw new Error(result.reason);
  return result.listing;
}

/** The fixture with one piece swapped, so a test cannot silently run against the unchanged page. */
function swap(from: string | RegExp, to: string): string {
  const changed = fixture.replace(from, to);
  if (changed === fixture) throw new Error(`not in the fixture: ${from}`);
  return changed;
}

describe("extract a building plot from baupilot.com", () => {
  beforeAll(async () => {
    await import("../../extension/extract.js");
  });

  it("reads every field of a plot", () => {
    const plot = listing(fixture);
    expect(plot).toMatchObject({
      source: "baupilot",
      sourceUrl: HREF,
      externalId: "GR99001",
      title: "Bauplatz Testweg Haus-Nr. 07 - Baugebiet '„Am Musterhang“'",
      listingKind: "sale",
      propertyType: "land",
      priceEur: 102315,
      plotAreaM2: 499,
      livingAreaM2: null,
      postalCode: "89999",
      city: "Beispieldorf",
      state: "Baden-Württemberg",
      street: "Testweg Haus-Nr. 07",
      latitude: null,
      provisionPercent: 0,
      leasehold: false,
      description: {
        object: "Ein ebener Bauplatz am Ortsrand.\n\nFragen an … oder Tel. ….",
        location: "Ruhige Lage mit Blick ins Tal, Postleitzahl 01067 ist woanders.\nRückfragen: …",
        furnishing: null,
        other: null,
      },
    });
    expect(plot.details).toEqual([
      { label: "Nutzung", value: "Allgemeines Wohngebiet" },
      { label: "Angebotsart", value: "Verkauf" },
      { label: "Fläche", value: "499 qm" },
      { label: "Flurstücknummer", value: "385/7" },
      { label: "Straße / Hausnummer", value: "Testweg Haus-Nr. 07" },
      { label: "Bauzwang", value: "Baubeginn innerhalb von 5 Jahren ab Kauf." },
      { label: "Einheimischenklausel", value: "nein" },
      { label: "Vollgeschosse", value: "II" },
      { label: "Anbieter", value: "Gemeinde Beispieldorf" },
      { label: "Bewerbungsfrist", value: "15.02.2027" },
      { label: "Baugebiet", value: "Am Musterhang" },
      { label: "Im Kaufpreis enthalten", value: "Erschließungskosten, Hausanschlusskosten" },
    ]);
    expect(plot).not.toHaveProperty("images");
  });

  it("sends no contact name, telephone number or e-mail address", () => {
    const body = JSON.stringify(listing(fixture));
    for (const secret of ["Erika", "erika.muster", "bauamt@", "@", "07999", "12345", "987654", "55501", "Max Muster"]) {
      expect(body).not.toContain(secret);
    }
  });

  it("accepts the bare host", () => {
    expect(listing(fixture, HREF.replace("www.", "")).source).toBe("baupilot");
  });

  it.each([
    ["an area page", "https://www.baupilot.com/beispieldorf/am-musterhang"],
    ["a town page", "https://www.baupilot.com/beispieldorf"],
    ["the start page", "https://www.baupilot.com/"],
    ["a search", "https://www.baupilot.com/suche?q=x"],
  ])("refuses %s", (_name, href) => {
    expect(extract(fixture, href)).toEqual({ ok: false, reason: REFUSAL });
  });

  it("refuses a three-segment page without a valid object number", () => {
    expect(extract(swap("GR99001", "X-1"))).toEqual({ ok: false, reason: REFUSAL });
    expect(extract("<html><body><h1>Bewerbung</h1></body></html>", "https://www.baupilot.com/Do/ApplyOnSite/1")).toEqual({
      ok: false,
      reason: REFUSAL,
    });
  });

  it("leaves the state unknown when the region is not in the menu", () => {
    expect(listing(swap('<a href="/region/testkreis">Testkreis</a><ul>', "<ul>")).state).toBeNull();
  });

  it("leaves the commission of a private seller unknown", () => {
    expect(listing(swap("Gemeinde Beispieldorf", "Privat")).provisionPercent).toBeNull();
    expect(listing(swap("Gemeinde Beispieldorf", "Stadtwerke Beispiel GmbH")).provisionPercent).toBeNull();
  });

  it.each(["Marktgemeinde", "Stadtverwaltung", "Gemeindeverwaltung", "Landratsamt"])("charges no commission for a %s", (name) => {
    expect(listing(swap("Gemeinde Beispieldorf", `${name} Beispieldorf`)).provisionPercent).toBe(0);
  });

  it("marks an Erbbaurecht offer as leasehold", () => {
    expect(listing(swap("<td>Verkauf</td>", "<td>Erbbaurecht</td>")).leasehold).toBe(true);
    expect(listing(swap("<td>Verkauf</td>", "<td>Erbpacht</td>")).leasehold).toBe(true);
  });

  it("falls back to the visible German amount", () => {
    expect(listing(swap('<meta itemprop="price" content="102315.00" />', "")).priceEur).toBe(102315);
  });

  it("keeps the area of a plot without a price", () => {
    const html = swap('<meta itemprop="price" content="102315.00" />', "").replace(/<strong>Kaufpreis.*<\/strong>/, "");
    expect(listing(html)).toMatchObject({ priceEur: null, plotAreaM2: 499 });
  });

  it("takes the area from the offer when the facts have none, and skips a placeholder street", () => {
    const html = swap("<tr><td>Fläche</td><td>499 qm</td></tr>", "").replace("<td>Testweg Haus-Nr. 07</td>", "<td>keine Angabe</td>");
    expect(listing(html)).toMatchObject({ plotAreaM2: 499, street: null });
  });

  it.each(["ca. 499 qm", "circa 499 m²"])("reads an approximate area written as %s", (value) => {
    expect(listing(swap("<td>499 qm</td>", `<td>${value}</td>`)).plotAreaM2).toBe(499);
    const offerOnly = swap("<tr><td>Fläche</td><td>499 qm</td></tr>", "").replace("Grundstücksgröße: 499 qm", `Grundstücksgröße: ${value}`);
    expect(listing(offerOnly).plotAreaM2).toBe(499);
  });

  it.each(["keine Angabe", "n/a", "auf Anfrage"])("takes the area from the offer when the facts say %s", (value) => {
    expect(listing(swap("<td>499 qm</td>", `<td>${value}</td>`)).plotAreaM2).toBe(499);
  });
});
