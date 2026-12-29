import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { energySourceOf, parseIngest } from "../../src/domain/ingest.js";
import { IMAGE_HOSTS, IMAGE_QUOTA } from "../../src/domain/types.js";

describe("parseIngest rental contracts", () => {
  it.each([
    ["unbefristet", "open"],
    ["befristet", "fixed"],
    ["Staffelmiete", "stepped"],
    ["Indexmiete", "indexed"],
    [null, null],
  ])("normalizes %s to %s", (rentContract, expected) => {
    const parsed = parseIngest({ listingKind: "rent", rentContract });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.rentContract).toBe(expected);
  });
});

describe("parseIngest location", () => {
  it("keeps an in-range point and marks it exact", () => {
    const parsed = parseIngest({
      title: "Altstadt",
      latitude: 48.537,
      longitude: 12.152,
      streetAddress: "Altstadt 1",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.latitude).toBe(48.537);
    expect(parsed.listing.longitude).toBe(12.152);
    expect(parsed.listing.locationPrecision).toBe("exact");
    expect(parsed.listing.street).toBe("Altstadt 1");
  });

  it("drops a point that is missing, out of range, or the 0,0 sentinel", () => {
    for (const coordinates of [
      { latitude: 48.5 },
      { latitude: 91, longitude: 11 },
      { lat: 0, lng: 0 },
    ]) {
      const parsed = parseIngest({ title: "Nowhere", ...coordinates });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.listing.latitude).toBeNull();
      expect(parsed.listing.longitude).toBeNull();
      expect(parsed.listing.locationPrecision).toBeNull();
    }
  });

  it("accepts the geoLat and geoLng aliases", () => {
    const parsed = parseIngest({ title: "Alias", geoLat: "48.37", geoLng: "10.89" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.latitude).toBe(48.37);
    expect(parsed.listing.longitude).toBe(10.89);
  });

  it("does not read a dotted coordinate as a German thousand", () => {
    const parsed = parseIngest({ title: "Dot", latitude: "48.137", longitude: "11.576" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.latitude).toBe(48.137);
    expect(parsed.listing.longitude).toBe(11.576);
    expect(parsed.listing.locationPrecision).toBe("exact");
  });

  it("accepts a comma as the decimal mark on a coordinate", () => {
    const parsed = parseIngest({ title: "Comma", geoLat: "48,137154", geoLng: "11,575382" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.latitude).toBe(48.137154);
    expect(parsed.listing.longitude).toBe(11.575382);
  });

  it("believes only an approximate precision from the client; anything else stays exact", () => {
    const approximate = parseIngest({ title: "Area", latitude: 48.5, longitude: 11.5, locationPrecision: "approximate" });
    const other = parseIngest({ title: "Other", latitude: 48.5, longitude: 11.5, locationPrecision: "city" });
    const absent = parseIngest({ title: "Absent", latitude: 48.5, longitude: 11.5 });
    for (const parsed of [approximate, other, absent]) expect(parsed.ok).toBe(true);
    if (!approximate.ok || !other.ok || !absent.ok) return;
    expect(approximate.listing.locationPrecision).toBe("approximate");
    expect(other.listing.locationPrecision).toBe("exact");
    expect(absent.listing.locationPrecision).toBe("exact");
  });

  it("has no precision without a point, even when the client sends one", () => {
    const parsed = parseIngest({ title: "No point", locationPrecision: "approximate" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.locationPrecision).toBeNull();
  });
});

describe("parseIngest details", () => {
  it("reads the added fields and records which keys the body carried", () => {
    const parsed = parseIngest({
      title: "Details",
      heatingSystem: "Zentralheizung",
      energySource: "Pellet-Heizung",
      parkingSpaces: "2",
      parkingType: "Tiefgarage",
      parkingPriceEur: "10.000 €",
      bathrooms: 2,
      bedrooms: 3,
      availableFrom: "sofort",
      listedAt: "2026-10-30T16:50:15.585Z",
      portalPreviousPriceEur: "329.000 €",
      portalMarketEurPerM2: 3730,
      portalMarketLowEurPerM2: "2.779",
      portalMarketHighEurPerM2: "4.514",
      description: { object: "Helle Wohnung.\r\n\r\n\r\n\r\nRuhig.", location: " Lage " },
      details: [{ label: "Heizungsart", value: "Zentralheizung" }, { label: "", value: "x" }, { label: "y", value: "" }],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing).toMatchObject({
      heatingSystem: "Zentralheizung",
      energySource: "Pellets",
      parkingSpaces: 2,
      parkingType: "underground",
      parkingPriceEur: 10000,
      bathrooms: 2,
      bedrooms: 3,
      availableFrom: "sofort",
      listedAt: "2026-10-30T16:50:15.585Z",
      portalPreviousPriceEur: 329000,
      portalMarketEurPerM2: 3730,
      portalMarketLowEurPerM2: 2779,
      portalMarketHighEurPerM2: 4514,
      description: { object: "Helle Wohnung.\n\nRuhig.", furnishing: null, location: "Lage", other: null },
      details: [{ label: "Heizungsart", value: "Zentralheizung" }],
    });
    expect(parsed.provided.has("parkingSpaces")).toBe(true);
    expect(parsed.provided.has("bedrooms")).toBe(true);
  });

  it("stores unknown and out-of-range values as null, never as zero", () => {
    const parsed = parseIngest({
      title: "Bad values",
      parkingSpaces: 0,
      parkingPriceEur: 0,
      bathrooms: 1.5,
      bedrooms: 400,
      listedAt: "1970-01-01",
      portalPreviousPriceEur: -5,
      parkingType: "somewhere",
      description: { object: "   " },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing).toMatchObject({
      parkingSpaces: null,
      parkingPriceEur: null,
      bathrooms: null,
      bedrooms: null,
      listedAt: null,
      portalPreviousPriceEur: null,
      parkingType: null,
      description: null,
      details: [],
    });
  });

  it("reads only an ISO date as the listing date, and never guesses a dotted or slashed one", () => {
    const read = (value: unknown) => {
      const parsed = parseIngest({ title: "Dated", listedAt: value });
      if (!parsed.ok) throw new Error("not ok");
      return parsed.listing.listedAt;
    };
    expect(read("2026-10-30T16:50:15.585Z")).toBe("2026-10-30T16:50:15.585Z");
    expect(read("2026-10-30")).toBe("2026-10-30T00:00:00.000Z");
    expect(read("05.03.2024")).toBeNull();
    expect(read("03/05/2024")).toBeNull();
    expect(read("yesterday")).toBeNull();
  });

  it("marks nothing as provided for a body from an older extension", () => {
    const parsed = parseIngest({ title: "Old", priceEur: 1 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.provided.size).toBe(0);
  });

  it("never stores a placeholder as a fuel or a heating system", () => {
    for (const placeholder of ["keine Angabe", "no_information", "No information", "n/a"]) {
      expect(energySourceOf(placeholder)).toBeNull();
      const parsed = parseIngest({ title: "Placeholder", heatingSystem: placeholder, energySource: placeholder });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.listing.heatingSystem).toBeNull();
      expect(parsed.listing.energySource).toBeNull();
    }
  });

  it("maps a fuel to one canonical label and keeps an unknown one as published", () => {
    expect(energySourceOf("Pellets")).toBe("Pellets");
    expect(energySourceOf("Luft-Wasser-Wärmepumpe")).toBe("Wärmepumpe");
    expect(energySourceOf("district_heating")).toBe("Fernwärme");
    expect(energySourceOf("Heizöl")).toBe("Öl");
    expect(energySourceOf("oil")).toBe("Öl");
    expect(energySourceOf("boiler")).toBe("boiler");
    expect(energySourceOf("Erdgas")).toBe("Gas");
    expect(energySourceOf("Nachtspeicher")).toBe("Strom");
    expect(energySourceOf("Brennstoffzelle")).toBe("Brennstoffzelle");
    expect(energySourceOf("")).toBeNull();
  });
});

describe("parseIngest images", () => {
  const ok = "https://pictures.immobilienscout24.de/listings/a-1.jpeg/ORIG/resize/1106x830%3E/format/webp/quality/73";

  it("keeps https images from the two portal CDNs, split into photos and floor plans", () => {
    const parsed = parseIngest({
      title: "Pictures",
      images: [
        { url: ok, caption: " Titelbild ", kind: "photo" },
        { url: "https://mms.immowelt.de/1/0/2/c/x.jpg", kind: "floorplan", caption: "1. OG" },
        { url: ok, caption: "duplicate" },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.images).toEqual([
      { url: ok, caption: "Titelbild", kind: "photo" },
      { url: "https://mms.immowelt.de/1/0/2/c/x.jpg", caption: "1. OG", kind: "floorplan" },
    ]);
    expect(parsed.provided.has("images")).toBe(true);
  });

  it("drops every other host, scheme and shape, without rewriting any of them", () => {
    const parsed = parseIngest({
      title: "Bad pictures",
      images: [
        { url: "http://mms.immowelt.de/x.jpg" },
        { url: "https://evil.example/x.jpg" },
        { url: "https://mms.immowelt.de.evil.example/x.jpg" },
        { url: "https://user:pass@mms.immowelt.de/x.jpg" }, // pragma: allowlist secret (a hostile URL on purpose)
        { url: "javascript:alert(1)" },
        { url: "data:image/png;base64,AAAA" },
        { url: "not a url" },
        "https://mms.immowelt.de/x.jpg",
        null,
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.images).toEqual([]);
  });

  it("refuses a port, a trailing dot and an over-long URL, and normalises case and a backslash to the real host", () => {
    const long = `https://mms.immowelt.de/${"a".repeat(2100)}.jpg`;
    const parsed = parseIngest({
      title: "Tricks",
      images: [
        { url: "https://mms.immowelt.de:8443/a.jpg" },
        { url: "https://mms.immowelt.de./a.jpg" },
        { url: long },
        { url: "https://MMS.Immowelt.DE/Upper.jpg", caption: "upper" },
        { url: "https:\\mms.immowelt.de\\back.jpg", caption: "back" },
        { url: "https://mms.immowelt.de\\@evil.example/x.jpg" },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const urls = parsed.listing.images.map((image) => new URL(image.url).host);
    expect(urls.every((host) => host === "mms.immowelt.de")).toBe(true);
    expect(parsed.listing.images.map((image) => image.caption)).toEqual(expect.arrayContaining(["upper", "back"]));
    expect(parsed.listing.images.some((image) => image.url.includes(":8443") || image.url.length > 2100)).toBe(false);
  });

  it("does not count a list of only refused URLs as provided, but does count an explicit empty list", () => {
    const refused = parseIngest({ title: "Refused", images: [{ url: "https://evil.example/x.jpg" }] });
    const empty = parseIngest({ title: "Empty", images: [] });
    expect(refused.ok && empty.ok).toBe(true);
    if (!refused.ok || !empty.ok) return;
    expect(refused.provided.has("images")).toBe(false);
    expect(empty.provided.has("images")).toBe(true);
  });

  it("caps photos at 30 and floor plans at 10 apart, so many photos never push the plans out", () => {
    const photos = Array.from({ length: 45 }, (_, index) => ({ url: `https://mms.immowelt.de/p${index}.jpg` }));
    const plans = Array.from({ length: 14 }, (_, index) => ({ url: `https://mms.immowelt.de/f${index}.jpg`, kind: "floorplan" }));
    const parsed = parseIngest({ title: "Many", images: [...photos, ...plans] });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.images.filter((image) => image.kind === "photo")).toHaveLength(30);
    expect(parsed.listing.images.filter((image) => image.kind === "floorplan")).toHaveLength(10);
    // The first of each kind is kept, in the order they came.
    expect(parsed.listing.images[0]?.url).toContain("p0.jpg");
    expect(parsed.listing.images.find((image) => image.kind === "floorplan")?.url).toContain("f0.jpg");
  });

  it("keeps the extension's quotas the same as the server's", () => {
    const source = fs.readFileSync(new URL("../../extension/extract.js", import.meta.url), "utf8");
    expect(Number(/const PHOTOS_MAX = (\d+)/.exec(source)?.[1])).toBe(IMAGE_QUOTA.photo);
    expect(Number(/const PLANS_MAX = (\d+)/.exec(source)?.[1])).toBe(IMAGE_QUOTA.floorplan);
  });

  it("keeps the extension's host list the same as the server's", () => {
    const source = fs.readFileSync(new URL("../../extension/extract.js", import.meta.url), "utf8");
    const match = /const IMAGE_HOSTS = \[([^\]]*)\]/.exec(source);
    expect(match).not.toBeNull();
    const extensionHosts = [...(match?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((item) => item[1]).sort();
    expect(extensionHosts).toEqual([...IMAGE_HOSTS].sort());
  });
});

describe("parseIngest priceOnRequest", () => {
  it("passes true through and treats missing or non-boolean values as false", () => {
    const yes = parseIngest({ title: "On request", priceOnRequest: true });
    expect(yes.ok).toBe(true);
    if (!yes.ok) return;
    expect(yes.listing.priceOnRequest).toBe(true);

    for (const raw of [undefined, false, "yes", 1, "true"]) {
      const body: Record<string, unknown> = { title: "Not explicit" };
      if (raw !== undefined) body.priceOnRequest = raw;
      const parsed = parseIngest(body);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.listing.priceOnRequest).toBe(false);
    }
  });
});

describe("parseIngest numbers sent as text", () => {
  it.each([
    ["118,5 kWh/(m²·a)", 118.5],
    ["118 kWh\n(m²*a), Klasse 4", 118],
    ["102.5 KWH/m² 2024", 102.5],
    ["kwh".repeat(1000), null],
  ])("reads the energy figure before the unit and ignores what follows (%#)", (energyKwh, expected) => {
    const parsed = parseIngest({ title: "Energy", energyKwh });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.listing.energyKwh).toBe(expected);
  });
});
