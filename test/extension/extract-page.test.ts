import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import { parseIngest } from "../../src/domain/ingest.js";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

type Extracted = {
  ok: true;
  listing: {
    source: string;
    externalId: string | null;
    title: string;
    priceEur: number | null;
    livingAreaM2: number | null;
    plotAreaM2: number | null;
    city: string;
    postalCode: string | null;
    state: string | null;
    latitude: number | null;
    longitude: number | null;
    locationPrecision: string | null;
    propertyType: string;
    listingKind: string;
  };
};

type ExtractGlobals = typeof globalThis & {
  duomoExtract: (doc: unknown, href: string) => Extracted | { ok: false; reason: string };
};

function extract(file: string, href: string) {
  const html = fs.readFileSync(new URL(file, import.meta.url), "utf8");
  const doc = new JSDOM(html).window.document;
  return (globalThis as ExtractGlobals).duomoExtract(doc, href);
}

function extractHtml(html: string, href: string) {
  const doc = new JSDOM(html).window.document;
  return (globalThis as ExtractGlobals).duomoExtract(doc, href);
}

function is24Page(location: string) {
  return `<!doctype html><html><head><script>
    IS24.expose = {"exposeMap":{"location":${location}}};
    keyValues = {"obj_purchasePrice":"100000","obj_scoutId":"5"};
  </script></head><body><h1>x</h1></body></html>`;
}

function immoweltRentalPage(price: Record<string, unknown>, description = "") {
  const classified = {
    rawData: { distributionType: "RENT", propertyType: "HOUSE" },
    tracking: { av_items: [{ price: 900 }] },
    sections: { price, mainDescription: { description } },
  };
  const payload = JSON.stringify(JSON.stringify({ app_demand_referral_cldp: { data: { classified } } }));
  return `<html><head><script>window["__UFRN_LIFECYCLE_SERVERREQUEST__"]=JSON.parse(${payload});</script></head><body></body></html>`;
}

describe("extract a saved exposé document", () => {
  beforeAll(async () => {
    await import("../../extension/extract.js");
  });

  it("reads price from keyValues, area and the point from obj_/geo_ fields, place from JSON-LD, and plot from the label", () => {
    const result = extract("./fixtures/synthetic-expose.html", "https://www.immobilienscout24.de/expose/999001");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({
      source: "immobilienscout24",
      externalId: "999001",
      title: "Altstadt apartment",
      priceEur: 465000,
      livingAreaM2: 92.5,
      plotAreaM2: 520,
      city: "Landshut",
      postalCode: "84028",
      state: "Bayern",
      latitude: 48.537,
      longitude: 12.152,
      propertyType: "apartment",
      listingKind: "sale",
    });
  });

  it("detects an Immowelt exposé and still prefers the earlier collectors over the decoys", () => {
    const result = extract("./fixtures/synthetic-immowelt.html", "https://www.immowelt.de/expose/iw-77");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({
      source: "immowelt",
      externalId: "iw-77",
      title: "Isar house",
      priceEur: 210000,
      livingAreaM2: 118,
      plotAreaM2: 640,
      city: "Landshut",
      postalCode: "84028",
      state: "Bayern",
      latitude: 48.537,
      longitude: 12.151,
      propertyType: "house",
      listingKind: "sale",
    });
  });

  it("reads the current ImmoScout24 layout: the town, the map point by path, no placeholders", () => {
    const result = extract("./fixtures/synthetic-is24-current.html", "https://www.immobilienscout24.de/expose/999002");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const listing = result.listing as typeof result.listing & Record<string, unknown>;
    expect(listing).toMatchObject({
      externalId: "999002",
      priceEur: 300000,
      livingAreaM2: 80.5,
      rooms: 3,
      // regio2 is the Kreis. The town comes from locationAddress, and the district would only repeat it.
      city: "Testdorf",
      district: null,
      postalCode: "80000",
      state: "Bayern",
      // The location object, not the bounding-box corners that share its key names.
      latitude: 48.5,
      longitude: 11.5,
      locationPrecision: "approximate",
      street: null,
      condition: null,
      energyCert: "bedarf",
      energyClass: "B",
      provisionPercent: null,
      provisionText: "siehe Sonstiges",
      rentedOut: false,
    });
    expect(String(listing.snippet)).toContain("Ruhige Wohnung im Testdorf");
    expect(listing).toMatchObject({
      heatingSystem: "Fußbodenheizung",
      parkingSpaces: 2,
      parkingType: "outdoor",
      parkingPriceEur: 10000,
      bathrooms: 2,
      bedrooms: 3,
      availableFrom: "sofort",
      energySource: null,
      listedAt: null,
      portalPreviousPriceEur: null,
    });
    const description = listing.description as Record<string, string | null>;
    expect(description.object).toBe("Ruhige Wohnung im Testdorf.\n\nNicht vermietet, sofort frei.");
    expect(description.furnishing).toContain("Fußbodenheizung");
    expect(description.location).toBe("Ruhige Lage.");
    expect(description.other).toBe("Provision siehe Expose.");
    // The gallery marks plans; the documents list repeats one of them under another size and adds one the gallery lacks.
    const images = listing.images as { url: string; caption: string | null; kind: string }[];
    expect(images.map((image) => [image.kind, image.caption])).toEqual([
      ["photo", "Titelbild"],
      ["floorplan", "Grundriss EG"],
      ["floorplan", "Freifläche"],
    ]);
    expect(images[0]?.url).toContain("1106x830");
    const details = listing.details as { label: string; value: string }[];
    expect(details).toContainEqual({ label: "Garage/ Stellplatz-Kaufpreis", value: "10.000 €" });
    expect(details).toContainEqual({ label: "Energieausweistyp", value: "Bedarfsausweis" });
    // A list without the is24qa- class (the agent block) is not an exposé fact.
    expect(details.some((pair) => pair.label === "Ihr Ansprechpartner")).toBe(false);
  });

  it("reads the current Immowelt layout from the double-encoded JSON, with the URL id and a polygon centre", () => {
    const result = extract(
      "./fixtures/synthetic-immowelt-current.html",
      "https://www.immowelt.de/expose/11111111-2222-3333-4444-555555555555",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const listing = result.listing as typeof result.listing & Record<string, unknown>;
    expect(listing).toMatchObject({
      source: "immowelt",
      externalId: "11111111-2222-3333-4444-555555555555",
      title: "Helle Wohnung im Testdorf",
      priceEur: 250000,
      livingAreaM2: 90.5,
      rooms: 3,
      city: "Testdorf",
      postalCode: "80000",
      state: "Bayern",
      latitude: 48.1,
      longitude: 11.1,
      locationPrecision: "approximate",
      propertyType: "apartment",
      listingKind: "sale",
      yearBuilt: 1985,
      energyClass: "D",
      energyKwh: 102.5,
      energyCert: "verbrauch",
      heating: "Zentralheizung",
      provisionPercent: 3.57,
      condition: "Well kept",
      floor: "1. Geschoss/2 Geschossen",
      rentedOut: false,
    });
    expect(listing.features).toEqual(["Keller", "1 Badezimmer", "Garten", "Außen-Stellplatz"]);
    expect(listing).toMatchObject({
      heatingSystem: "Zentralheizung",
      energySource: "Pellets",
      parkingSpaces: 1,
      parkingType: "outdoor",
      parkingPriceEur: null,
      bathrooms: 1,
      bedrooms: 2,
      listedAt: "2026-10-01T10:00:00.000Z",
      portalPreviousPriceEur: 270000,
      portalMarketEurPerM2: 3000,
      portalMarketLowEurPerM2: 2400,
      portalMarketHighEurPerM2: 3600,
    });
    const description = listing.description as Record<string, string | null>;
    expect(description.object).toBe("Helle Wohnung.\n\nDie Wohnung wurde ca. im Jahr 2015 renoviert. Nicht vermietet.");
    expect(description.location).toBe("Ruhige Lage am Ortsrand.");
    expect(description.furnishing).toContain("Pkw-Stellplatz");
    // Photos and the floor plan are separated. A picture from another host is left out here as well as on the server.
    const images = listing.images as { url: string; caption: string | null; kind: string }[];
    expect(images.filter((image) => image.kind === "floorplan").map((image) => image.caption)).toEqual(["1. Obergeschoss"]);
    expect(images.filter((image) => image.kind === "photo").map((image) => image.caption)).toEqual(["Titelbild", "Küche"]);
    const details = listing.details as { label: string; value: string }[];
    expect(details).toContainEqual({ label: "Außenbereich", value: "Außen-Stellplatz" });
    expect(details).toContainEqual({ label: "Energieträger", value: "Pellets" });
  });

  it("treats a missing showFullAddress as approximate, and ignores a point the portal marks unavailable", () => {
    const missing = extractHtml(is24Page('{"latitude":48.5,"longitude":11.5,"coordinateAvailable":true}'), "https://www.immobilienscout24.de/expose/5");
    const full = extractHtml(is24Page('{"latitude":48.5,"longitude":11.5,"coordinateAvailable":true,"showFullAddress":true}'), "https://www.immobilienscout24.de/expose/5");
    const unavailable = extractHtml(is24Page('{"latitude":48.5,"longitude":11.5,"coordinateAvailable":false}'), "https://www.immobilienscout24.de/expose/5");
    for (const result of [missing, full, unavailable]) expect(result.ok).toBe(true);
    if (!missing.ok || !full.ok || !unavailable.ok) return;
    expect(missing.listing).toMatchObject({ latitude: 48.5, locationPrecision: "approximate" });
    expect(full.listing).toMatchObject({ latitude: 48.5, locationPrecision: "exact" });
    expect(unavailable.listing).toMatchObject({ latitude: null, longitude: null, locationPrecision: null });
  });

  it("keeps the floor plans of a listing with more photos than the cap, on both portals", () => {
    const photos = Array.from({ length: 45 }, (_, index) => `https://mms.immowelt.de/p${index}-0000-4000-8000-000000000000.jpg`);
    const classified = {
      metadata: { legacyId: "iw-many" },
      rawData: { distributionType: "BUY", propertyType: "APARTMENT" },
      // A real exposé carries at least a price; the guard that refuses a page with no listing data is tested elsewhere.
      tracking: { av_items: [{ price: 300000 }] },
      domains: {
        medias: {
          images: photos.map((url) => ({ url, description: "photo" })),
          floorplans: [{ url: "https://mms.immowelt.de/plan-0000-4000-8000-000000000001.jpg", description: "plan" }],
        },
      },
      sections: {},
    };
    const root = { app_demand_referral_cldp: { data: { classified } } };
    const html = `<!doctype html><html><head><script id="__UFRN_LIFECYCLE_SERVERREQUEST__">window["__UFRN_LIFECYCLE_SERVERREQUEST__"]=JSON.parse(${JSON.stringify(JSON.stringify(root))});</script></head><body></body></html>`;
    const iw = extractHtml(html, "https://www.immowelt.de/expose/iw-many");
    expect(iw.ok).toBe(true);
    if (!iw.ok) return;
    const iwImages = (iw.listing as Record<string, unknown>).images as { kind: string }[];
    expect(iwImages.filter((image) => image.kind === "photo")).toHaveLength(30);
    expect(iwImages.filter((image) => image.kind === "floorplan")).toHaveLength(1);

    const gallery = [
      ...Array.from({ length: 45 }, (_, index) => ({ id: String(index), caption: "photo", fullSizePictureUrl: `https://pictures.immobilienscout24.de/listings/aaaaaaaa-0000-4000-8000-${String(index).padStart(12, "0")}.jpeg`, type: "PICTURE" })),
      { id: "p", caption: "plan", fullSizePictureUrl: "https://pictures.immobilienscout24.de/listings/bbbbbbbb-0000-4000-8000-000000000001.jpeg", type: "FLOORPLAN" },
    ];
    const is24Html = `<!doctype html><html><head><script>keyValues = {"obj_purchasePrice":"1","obj_scoutId":"9"}; IS24.expose = { galleryData: ${JSON.stringify({ images: gallery })} };</script></head><body></body></html>`;
    const is24 = extractHtml(is24Html, "https://www.immobilienscout24.de/expose/9");
    expect(is24.ok).toBe(true);
    if (!is24.ok) return;
    const is24Images = (is24.listing as Record<string, unknown>).images as { kind: string }[];
    expect(is24Images.filter((image) => image.kind === "photo")).toHaveLength(30);
    expect(is24Images.filter((image) => image.kind === "floorplan")).toHaveLength(1);
  });

  it("does not read the next object when locationAddress is null", () => {
    const html = `<!doctype html><html><head><script>
      IS24.expose = {locationAddress: null, other: {city: "Wrongtown"}};
      keyValues = {"obj_regio2":"Beispiel_Kreis","obj_regio3":"Realdorf","obj_purchasePrice":"1","obj_scoutId":"6"};
    </script></head><body><h1>x</h1></body></html>`;
    const result = extractHtml(html, "https://www.immobilienscout24.de/expose/6");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing.city).toBe("Realdorf");
  });

  it("rejects a results page", () => {
    const result = extract(
      "./fixtures/synthetic-expose.html",
      "https://www.immobilienscout24.de/Suche/de/bayern/landshut/wohnung-kaufen",
    );
    expect(result).toEqual({
      ok: false,
      reason: "Open a single listing on ImmoScout24 or Immowelt, not a results page.",
    });
  });

  it.each([
    ["synthetic-is24-rent.html", "https://www.immobilienscout24.de/expose/999003", "immobilienscout24", "apartment", 800, 1050, 2400, 60],
    ["synthetic-immowelt-rent.html", "https://www.immowelt.de/expose/rental-house", "immowelt", "house", 900, 1200, 2700, 80],
  ] as const)("keeps rental costs separate through ingest and analysis: %s", (file, href, source, propertyType, cold, warm, deposit, area) => {
    const result = extract(`./fixtures/${file}`, href);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({ source, propertyType, listingKind: "rent", priceEur: cold, coldRentEur: cold, warmRentEur: warm, depositEur: deposit, hausgeldEur: null });
    const parsed = parseIngest(result.listing);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing).toMatchObject({ offer: "rent", priceEur: cold, coldRentEur: cold, warmRentEur: warm, depositEur: deposit, rentContract: null });
    const analysis = analyze(parsed.listing, DEFAULT_ASSUMPTIONS);
    expect(analysis).toMatchObject({ score: null, verdict: "rent", monthlyDebt: null });
    expect(analysis.rentPerM2).toBeCloseTo(cold / area);
  });

  it("does not infer a warm rent from Immowelt service charges or heating-included text", () => {
    const html = fs.readFileSync(new URL("./fixtures/synthetic-immowelt-rent.html", import.meta.url), "utf8")
      .replace("Gesamtmiete:", "Andere Kosten:");
    const result = extractHtml(html, "https://www.immowelt.de/expose/rental-house");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({ priceEur: 900, warmRentEur: null, depositEur: 2700 });
  });

  it("prefers labelled Immowelt costs to tracking and description, and reads a component-only deposit", () => {
    const html = immoweltRentalPage({
      base: {
        main: { label: { main: "Kaltmiete" }, value: { main: { value: "950 €" } } },
        details: [{ label: { main: "Warmmiete" }, value: { main: { value: "1.250 €" } } }],
      },
      components: [{ units: [{ details: [{ prices: [{ label: { main: "Kaution" }, value: { main: { value: "2.850 €" } } }] }] }] }],
    }, "Gesamtmiete: 1.200 € / Monat");
    const result = extractHtml(html, "https://www.immowelt.de/expose/rental-house");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({ priceEur: 950, coldRentEur: 950, warmRentEur: 1250, depositEur: 2850 });
  });

  it("keeps an Immowelt deposit stated in rent multiples unknown", () => {
    const result = extractHtml(immoweltRentalPage({ additional: [{ label: "Kaution", text: "3 Kaltmieten" }] }), "https://www.immowelt.de/expose/rental-house");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({ priceEur: 900, warmRentEur: null, depositEur: null });
  });

  it("accepts a nested additional-cost label and retains a total before a later prose entry", () => {
    const result = extractHtml(immoweltRentalPage({
      base: { details: [{ label: { main: "Warmmiete" }, value: { main: { value: "1.250 €" } } }] },
      additional: [{ label: { main: "Kaution" }, text: "2700" }, { label: "Warmmiete", text: "in Warmmiete enthalten" }],
    }), "https://www.immowelt.de/expose/rental-house");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({ warmRentEur: 1250, depositEur: 2700 });
  });

  it("skips prose deposit nodes before a numeric deposit and preserves an explicit zero", () => {
    for (const [value, expected] of [["2.400 €", 2400], ["0 €", 0]] as const) {
      const result = extractHtml(`<html><head><script>keyValues = {"obj_immotype":"wohnung_miete","obj_baseRent":"800"};</script></head>
        <body><dl><dt>Kaution</dt><dd>3 Kaltmieten</dd><dt>Kaution</dt><dd>${value}</dd></dl></body></html>`, "https://www.immobilienscout24.de/expose/999003");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.listing).toMatchObject({ depositEur: expected });
    }
  });

  it.each(["3 Monatskaltmieten", "3 Kaltmieten", "3 Nettokaltmieten", "2.400 € (3 Kaltmieten)", "auf Anfrage", ""])("does not turn an unknown deposit (%s) into a euro amount", (deposit) => {
    const result = extractHtml(`<!doctype html><html><head><script>
      keyValues = {"obj_immotype":"wohnung_miete","obj_baseRent":"800"};
      </script></head><body><dl><dt>Kaution</dt><dd>${deposit}</dd></dl></body></html>`, "https://www.immobilienscout24.de/expose/999003");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({ depositEur: null, warmRentEur: null });
  });

  it("reads total rent from a labelled DOM pair when tracking omits it", () => {
    const result = extractHtml(`<!doctype html><html><head><script>
      keyValues = {"obj_immotype":"wohnung_miete","obj_baseRent":"800"};
      </script></head><body><dl><dt>Gesamtmiete</dt><dd>1.050 €</dd></dl></body></html>`, "https://www.immobilienscout24.de/expose/999003");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.listing).toMatchObject({ priceEur: 800, warmRentEur: 1050 });
  });

  it("sets priceOnRequest from the price or rent field only, never from title or description text", () => {
    const onRequestBuy = extractHtml(`<!doctype html><html><head><script>
      keyValues = {"obj_purchasePrice":"Preis auf Anfrage","obj_livingSpace":"92","obj_noRooms":"3"};
      </script></head><body><h1>Villa</h1></body></html>`, "https://www.immobilienscout24.de/expose/999010");
    expect(onRequestBuy.ok).toBe(true);
    if (!onRequestBuy.ok) return;
    expect(onRequestBuy.listing).toMatchObject({ priceEur: null, priceOnRequest: true, livingAreaM2: 92 });

    const onRequestRent = extractHtml(`<!doctype html><html><head><script>
      keyValues = {"obj_immotype":"wohnung_miete","obj_baseRent":"auf Anfrage","obj_livingSpace":"70"};
      </script></head><body><h1>Flat</h1></body></html>`, "https://www.immobilienscout24.de/expose/999011");
    expect(onRequestRent.ok).toBe(true);
    if (!onRequestRent.ok) return;
    expect(onRequestRent.listing).toMatchObject({ listingKind: "rent", priceEur: null, priceOnRequest: true });

    const priced = extract("./fixtures/synthetic-expose.html", "https://www.immobilienscout24.de/expose/999001");
    expect(priced.ok).toBe(true);
    if (!priced.ok) return;
    expect(priced.listing).toMatchObject({ priceEur: 465000, priceOnRequest: false });

    const textOnly = extractHtml(`<!doctype html><html><head><script>
      keyValues = {"obj_livingSpace":"92","obj_noRooms":"3"};
      </script></head><body><h1>Wohnung — Preis auf Anfrage</h1><main><p>Preis auf Anfrage im Objekttext.</p></main></body></html>`, "https://www.immobilienscout24.de/expose/999012");
    expect(textOnly.ok).toBe(true);
    if (!textOnly.ok) return;
    expect(textOnly.listing).toMatchObject({ priceEur: null, priceOnRequest: false });

    const domLabel = extractHtml(`<!doctype html><html><head><script>
      keyValues = {"obj_livingSpace":"92","obj_noRooms":"3"};
      </script></head><body><dl><dt>Kaufpreis</dt><dd>Preis auf Anfrage</dd></dl></body></html>`, "https://www.immobilienscout24.de/expose/999013");
    expect(domLabel.ok).toBe(true);
    if (!domLabel.ok) return;
    expect(domLabel.listing).toMatchObject({ priceEur: null, priceOnRequest: true });

    const iwBuyPayload = JSON.stringify({
      app: {
        data: {
          classified: {
            metadata: { legacyId: "iw-on-request-1" },
            rawData: { distributionType: "BUY", propertyType: "APARTMENT" },
            advertising: { tracking_config: { Wohnflaeche: "88" } },
            sections: {
              price: { base: { main: { value: { main: { value: "Preis auf Anfrage" } } } } },
            },
          },
        },
      },
    });
    const iwBuy = extractHtml(
      `<!doctype html><html><head><script id="__UFRN_LIFECYCLE_SERVERREQUEST__">window["__UFRN_LIFECYCLE_SERVERREQUEST__"]=JSON.parse(${JSON.stringify(iwBuyPayload)});</script></head><body></body></html>`,
      "https://www.immowelt.de/expose/iw-on-request-1",
    );
    expect(iwBuy.ok).toBe(true);
    if (!iwBuy.ok) return;
    expect(iwBuy.listing).toMatchObject({ priceEur: null, priceOnRequest: true });
  });
});
