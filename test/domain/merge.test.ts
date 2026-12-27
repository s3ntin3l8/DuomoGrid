import { describe, expect, it } from "vitest";
import { parseIngest } from "../../src/domain/ingest.js";
import {
  findExisting,
  mergeIngest,
  type MergeExisting,
  type MergeOptions,
  type MergeResult,
} from "../../src/domain/merge.js";

const NOW = "2026-12-03T10:00:00.000Z";

/** The body the extension sends, with the same parser the route uses. */
function ingest(body: Record<string, unknown> = {}) {
  const parsed = parseIngest({ title: "Test listing", priceEur: 300000, ...body });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed;
}

/** A stored row with every column the merge reads set to a neutral value. */
function stored(overrides: Partial<MergeExisting> = {}): MergeExisting {
  return {
    id: "listing-1",
    source: "immowelt",
    externalId: "iw-1",
    sourceUrl: "https://www.immowelt.de/expose/iw-1",
    offer: "buy",
    latitude: null,
    longitude: null,
    locationPrecision: null,
    brwStatus: null,
    brwZone: null,
    brwEurPerM2: null,
    brwStichtag: null,
    brwSource: null,
    street: null,
    notes: "",
    status: "open",
    createdAt: "2026-01-01T00:00:00.000Z",
    offlineSince: null,
    coldRentEur: null,
    warmRentEur: null,
    condoFeeEur: null,
    listedAt: null,
    portalPreviousPriceEur: null,
    heatingSystem: null,
    energySource: null,
    parkingSpaces: null,
    parkingType: null,
    parkingPriceEur: null,
    bathrooms: null,
    bedrooms: null,
    availableFrom: null,
    portalMarketEurPerM2: null,
    portalMarketLowEurPerM2: null,
    portalMarketHighEurPerM2: null,
    descriptionJson: null,
    detailsJson: null,
    imagesJson: null,
    llmExtractionJson: null,
    ...overrides,
  };
}

function options(overrides: Partial<MergeOptions> = {}): MergeOptions {
  return { updateOnly: false, latestPrice: null, seenPrices: 0, now: NOW, newId: "new-id", ...overrides };
}

function asUpdate(result: MergeResult) {
  if (result.kind !== "update") throw new Error(`expected an update, got ${result.kind}`);
  return result;
}

function asInsert(result: MergeResult) {
  if (result.kind !== "insert") throw new Error(`expected an insert, got ${result.kind}`);
  return result;
}

describe("findExisting", () => {
  it("matches on source and external id even when the URL moved", () => {
    const row = { source: "immowelt", externalId: "iw-1", sourceUrl: "https://www.immowelt.de/expose/old" };
    expect(
      findExisting([row], { source: "immowelt", externalId: "iw-1", sourceUrl: "https://www.immowelt.de/expose/new" }),
    ).toBe(row);
  });

  it("does not match another source's external id", () => {
    const row = { source: "immowelt", externalId: "42", sourceUrl: "https://www.immowelt.de/expose/42" };
    expect(
      findExisting([row], { source: "immobilienscout24", externalId: "42", sourceUrl: "https://example.test/other" }),
    ).toBeUndefined();
  });

  it("falls back to an exact source URL longer than 8 characters", () => {
    const row = { source: "manual", externalId: null, sourceUrl: "https://example.test/one" };
    expect(findExisting([row], { source: "manual", externalId: null, sourceUrl: "https://example.test/one" })).toBe(row);
  });

  it("ignores a source URL of 8 characters or less", () => {
    const row = { source: "manual", externalId: null, sourceUrl: "short" };
    expect(findExisting([row], { source: "manual", externalId: null, sourceUrl: "short" })).toBeUndefined();
  });
});

describe("mergeIngest upsert", () => {
  it("creates a new row and observation at the passed timestamp", () => {
    const parsed = ingest({ title: "New flat", priceEur: 320000 });
    const result = asInsert(mergeIngest(undefined, parsed.listing, parsed.provided, options()));

    expect(result.id).toBe("new-id");
    expect(result.row).toMatchObject({
      id: "new-id",
      title: "New flat",
      notes: "",
      status: "open",
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(result.observation).toEqual({ priceEur: 320000, coldRentEur: null, warmRentEur: null, condoFeeEur: null });
  });

  it("overwrites the extracted fields but keeps notes, status and createdAt", () => {
    const existing = stored({ notes: "Ask about the roof", status: "visit", createdAt: "2026-01-01T00:00:00.000Z" });
    const parsed = ingest({ title: "Renamed", livingAreaM2: 101 });
    const result = asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 300000 })));

    expect(result.row).toMatchObject({
      title: "Renamed",
      livingAreaM2: 101,
      notes: "Ask about the roof",
      status: "visit",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: NOW,
    });
  });

  it("still creates a sparse row, but refuses a sparse save over a stored one", () => {
    const sparse = ingest({ priceEur: null, livingAreaM2: null, rooms: null });
    const created = asInsert(mergeIngest(undefined, sparse.listing, sparse.provided, options()));
    expect(created.row.id).toBe("new-id");
    expect(created.observation?.priceEur).toBeNull();

    const refused = mergeIngest(stored(), sparse.listing, sparse.provided, options({ latestPrice: 300000 }));
    expect(refused.kind).toBe("refused");
    if (refused.kind !== "refused") return;
    expect(refused.error).toContain("nothing was stored");
  });

  it("refuses a partial save with no price over a priced listing unless priceOnRequest is true", () => {
    const partial = ingest({ priceEur: null, coldRentEur: null, livingAreaM2: 92, rooms: 3, title: "Gleich geht's weiter" });
    const refused = mergeIngest(stored(), partial.listing, partial.provided, options({ latestPrice: 465000 }));
    expect(refused).toEqual({
      kind: "refused",
      error: "The save has no price, but the stored listing has one. The page has probably not loaded completely; nothing was stored.",
    });

    const explicit = ingest({ priceEur: null, coldRentEur: null, livingAreaM2: 92, rooms: 3, priceOnRequest: true });
    const updated = asUpdate(mergeIngest(stored(), explicit.listing, explicit.provided, options({ latestPrice: 465000 })));
    expect(updated.observation?.priceEur).toBeNull();

    const unchecked = mergeIngest(stored(), partial.listing, partial.provided, options({ updateOnly: true, latestPrice: 465000 }));
    expect(unchecked.kind).toBe("unchanged");
  });

  it("allows a no-price re-save when the stored listing already has no price", () => {
    const partial = ingest({ priceEur: null, coldRentEur: null, livingAreaM2: 92, rooms: 3 });
    const updated = asUpdate(mergeIngest(stored(), partial.listing, partial.provided, options({ latestPrice: null })));
    expect(updated.row.livingAreaM2).toBe(92);
  });

  it("refuses a buy re-save with no purchase price even when coldRentEur is present", () => {
    const rentedSale = ingest({ offer: "buy", priceEur: null, coldRentEur: 1200, livingAreaM2: 92, rooms: 3 });
    expect(mergeIngest(stored(), rentedSale.listing, rentedSale.provided, options({ latestPrice: 465000 })).kind).toBe(
      "refused",
    );
  });
});

describe("mergeIngest extra fields", () => {
  it("keeps a stored extra when the body does not carry the key", () => {
    const existing = stored({ heatingSystem: "Zentralheizung", parkingSpaces: 2 });
    const parsed = ingest();
    const result = asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 300000 })));
    expect(result.row).toMatchObject({ heatingSystem: "Zentralheizung", parkingSpaces: 2 });
  });

  it("clears a stored extra when the body carries null", () => {
    const existing = stored({ heatingSystem: "Zentralheizung", parkingSpaces: 2 });
    const parsed = ingest({ heatingSystem: null, parkingSpaces: null });
    const result = asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 300000 })));
    expect(result.row).toMatchObject({ heatingSystem: null, parkingSpaces: null });
  });

  it("replaces a stored extra when the body carries a value", () => {
    const existing = stored({ heatingSystem: "Zentralheizung" });
    const parsed = ingest({ heatingSystem: "Fussbodenheizung" });
    const result = asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 300000 })));
    expect(result.row.heatingSystem).toBe("Fussbodenheizung");
  });

  it("keeps the cached LLM extraction while the description stays, and clears it when the text changes", () => {
    const descriptionJson = JSON.stringify({ object: "Original.", furnishing: null, location: null, other: null });
    const existing = stored({ descriptionJson, llmExtractionJson: "{\"items\":[]}" });
    const unchanged = ingest({ description: { object: "Original." } });
    expect(
      asUpdate(mergeIngest(existing, unchanged.listing, unchanged.provided, options({ latestPrice: 300000 }))).row
        .llmExtractionJson,
    ).toBe("{\"items\":[]}");

    const changed = ingest({ description: { object: "Changed." } });
    expect(
      asUpdate(mergeIngest(existing, changed.listing, changed.provided, options({ latestPrice: 300000 }))).row
        .llmExtractionJson,
    ).toBeNull();
  });
});

describe("mergeIngest point handling", () => {
  it("stores a point the save includes and marks it exact unless the client says approximate", () => {
    const exact = ingest({ latitude: 48.537, longitude: 12.152 });
    expect(asInsert(mergeIngest(undefined, exact.listing, exact.provided, options())).row).toMatchObject({
      latitude: 48.537,
      longitude: 12.152,
      locationPrecision: "exact",
    });

    const approximate = ingest({ latitude: 48.8, longitude: 11.46, locationPrecision: "approximate" });
    expect(asInsert(mergeIngest(undefined, approximate.listing, approximate.provided, options())).row.locationPrecision).toBe(
      "approximate",
    );
  });

  it("never lets an approximate point replace a stored exact one", () => {
    const existing = stored({ latitude: 48.83, longitude: 11.47, locationPrecision: "exact" });
    const parsed = ingest({ latitude: 48.8, longitude: 11.46, locationPrecision: "approximate" });
    const result = asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 300000 })));

    expect(result.row).toMatchObject({ latitude: 48.83, longitude: 11.47, locationPrecision: "exact" });
  });

  it("lets an approximate point replace an approximate one, and an exact point replace either", () => {
    const approximate = stored({ latitude: 48.8, longitude: 11.46, locationPrecision: "approximate" });
    const nudged = ingest({ latitude: 48.81, longitude: 11.47, locationPrecision: "approximate" });
    expect(
      asUpdate(mergeIngest(approximate, nudged.listing, nudged.provided, options({ latestPrice: 300000 }))).row,
    ).toMatchObject({ latitude: 48.81, locationPrecision: "approximate" });

    const exact = ingest({ latitude: 48.9, longitude: 11.5, locationPrecision: "exact" });
    expect(asUpdate(mergeIngest(approximate, exact.listing, exact.provided, options({ latestPrice: 300000 }))).row).toMatchObject(
      { latitude: 48.9, locationPrecision: "exact" },
    );
  });

  it("keeps the stored point and precision when the save has only one coordinate or none", () => {
    const existing = stored({ latitude: 48.83, longitude: 11.47, locationPrecision: "exact" });
    for (const body of [{ latitude: 47.1 }, { longitude: 9.1 }, {}]) {
      const parsed = ingest(body);
      expect(
        asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 300000 }))).row,
      ).toMatchObject({ latitude: 48.83, longitude: 11.47, locationPrecision: "exact" });
    }
  });

  it("stores a street whenever the save includes one and keeps the stored one otherwise", () => {
    const existing = stored({ street: "Altstadt 1" });
    const moved = ingest({ street: "Altstadt 12" });
    expect(
      asUpdate(mergeIngest(existing, moved.listing, moved.provided, options({ latestPrice: 300000 }))).row.street,
    ).toBe("Altstadt 12");

    const omitted = ingest();
    expect(
      asUpdate(mergeIngest(existing, omitted.listing, omitted.provided, options({ latestPrice: 300000 }))).row.street,
    ).toBe("Altstadt 1");
  });

  it("keeps a cached land value while the point stays and clears it when the point moves", () => {
    const cache = { brwStatus: "published", brwZone: "Zone", brwEurPerM2: 2000, brwStichtag: "01.01.2026", brwSource: "BY-2026" };
    const existing = stored({ latitude: 48.815, longitude: 11.509, locationPrecision: "approximate", ...cache });

    const same = ingest({ latitude: 48.815, longitude: 11.509, locationPrecision: "approximate" });
    expect(
      asUpdate(mergeIngest(existing, same.listing, same.provided, options({ latestPrice: 300000 }))).row,
    ).toMatchObject(cache);

    const moved = ingest({ latitude: 48.82, longitude: 11.509, locationPrecision: "approximate" });
    expect(
      asUpdate(mergeIngest(existing, moved.listing, moved.provided, options({ latestPrice: 300000 }))).row,
    ).toMatchObject({ brwStatus: null, brwZone: null, brwEurPerM2: null, brwStichtag: null, brwSource: null });
  });
});

describe("mergeIngest portal previous price", () => {
  it("keeps the first value reported", () => {
    const existing = stored({ portalPreviousPriceEur: 329000 });
    const parsed = ingest({ portalPreviousPriceEur: 319000 });
    expect(
      asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 310000 }))).row
        .portalPreviousPriceEur,
    ).toBe(329000);
  });

  it("accepts it only while at most one price has been seen", () => {
    const parsed = ingest({ portalPreviousPriceEur: 320000 });
    expect(
      asUpdate(
        mergeIngest(
          stored(),
          parsed.listing,
          parsed.provided,
          options({ updateOnly: true, latestPrice: null, seenPrices: 1 }),
        ),
      ).row.portalPreviousPriceEur,
    ).toBe(320000);

    const second = mergeIngest(
      stored(),
      parsed.listing,
      parsed.provided,
      options({ updateOnly: true, latestPrice: 300000, seenPrices: 2 }),
    );
    expect(second.kind).toBe("unchanged");
  });

  it("stores nothing when the body does not carry the key", () => {
    const existing = stored({ portalPreviousPriceEur: null });
    const parsed = ingest();
    const result = asUpdate(mergeIngest(existing, parsed.listing, parsed.provided, options({ latestPrice: 310000 })));
    expect(result.row.portalPreviousPriceEur).toBeNull();
  });
});

describe("mergeIngest observations", () => {
  it("writes one only when the price changed or the previous one was null", () => {
    const existing = stored();

    const same = ingest({ priceEur: 300000 });
    expect(
      asUpdate(mergeIngest(existing, same.listing, same.provided, options({ latestPrice: 300000 }))).observation,
    ).toBeNull();

    const changed = ingest({ priceEur: 280000 });
    expect(
      asUpdate(mergeIngest(existing, changed.listing, changed.provided, options({ latestPrice: 300000 }))).observation,
    ).toEqual({ priceEur: 280000, coldRentEur: null, warmRentEur: null, condoFeeEur: null });

    const noPreviousPrice = ingest({ priceEur: null, livingAreaM2: 90 });
    expect(
      asUpdate(mergeIngest(existing, noPreviousPrice.listing, noPreviousPrice.provided, options({ latestPrice: null })))
        .observation?.priceEur,
    ).toBeNull();
  });
});

describe("mergeIngest updateOnly", () => {
  it("stores nothing for a listing that is not saved yet", () => {
    const parsed = ingest();
    expect(mergeIngest(undefined, parsed.listing, parsed.provided, options({ updateOnly: true }))).toEqual({
      kind: "not-saved",
    });
  });

  it("writes only the new observation and the columns a price check learns", () => {
    const existing = stored({ listedAt: "2026-10-30T12:00:00.000Z", portalPreviousPriceEur: 420000 });
    const parsed = ingest({ priceEur: 380000 });
    const result = asUpdate(
      mergeIngest(existing, parsed.listing, parsed.provided, options({ updateOnly: true, latestPrice: 400000, seenPrices: 1 })),
    );

    expect(Object.keys(result.row).sort()).toEqual(["listedAt", "portalPreviousPriceEur", "updatedAt"]);
    expect(result.row).toMatchObject({
      listedAt: "2026-10-30T12:00:00.000Z",
      portalPreviousPriceEur: 420000,
      updatedAt: NOW,
    });
    expect(result.observation).toEqual({ priceEur: 380000, coldRentEur: null, warmRentEur: null, condoFeeEur: null });
  });

  it("writes nothing when the price and listing date are unchanged", () => {
    const existing = stored({ listedAt: "2026-10-30T12:00:00.000Z" });
    const parsed = ingest({ priceEur: 400000, listedAt: "2026-10-30T12:00:00.000Z" });
    expect(
      mergeIngest(existing, parsed.listing, parsed.provided, options({ updateOnly: true, latestPrice: 400000, seenPrices: 2 })),
    ).toEqual({ kind: "unchanged", id: "listing-1", observation: null });
  });

  it("writes a listing date the stored row did not have", () => {
    const existing = stored({ listedAt: null });
    const parsed = ingest({ priceEur: 400000, listedAt: "2026-11-01T00:00:00.000Z" });
    const result = asUpdate(
      mergeIngest(existing, parsed.listing, parsed.provided, options({ updateOnly: true, latestPrice: 400000, seenPrices: 2 })),
    );
    expect(result.row.listedAt).toBe("2026-11-01T00:00:00.000Z");
    expect(result.observation).toBeNull();
  });

  it("never records a null or non-positive price", () => {
    const existing = stored();
    for (const priceEur of [null, 0, -5]) {
      const parsed = ingest({ priceEur });
      expect(
        mergeIngest(existing, parsed.listing, parsed.provided, options({ updateOnly: true, latestPrice: 400000, seenPrices: 2 }))
          .kind,
      ).toBe("unchanged");
    }
  });

  it("keeps a rental's cold rent in step with a new rent", () => {
    const existing = stored({ offer: "rent", coldRentEur: 1000, warmRentEur: 1400 });
    const parsed = ingest({ listingKind: "rent", priceEur: 1200, coldRentEur: 1200 });
    const result = asUpdate(
      mergeIngest(existing, parsed.listing, parsed.provided, options({ updateOnly: true, latestPrice: 1000, seenPrices: 1 })),
    );
    expect(result.row.coldRentEur).toBe(1200);
    expect(result.observation).toEqual({ priceEur: 1200, coldRentEur: 1200, warmRentEur: 1400, condoFeeEur: null });
  });

  it("accepts the earlier price while at most one price has been seen", () => {
    const parsed = ingest({ priceEur: 400000, portalPreviousPriceEur: 410000 });
    const accepted = asUpdate(
      mergeIngest(stored(), parsed.listing, parsed.provided, options({ updateOnly: true, latestPrice: 400000, seenPrices: 1 })),
    );
    expect(accepted.row.portalPreviousPriceEur).toBe(410000);

    const ignored = mergeIngest(
      stored(),
      parsed.listing,
      parsed.provided,
      options({ updateOnly: true, latestPrice: 400000, seenPrices: 2 }),
    );
    expect(ignored.kind).toBe("unchanged");
  });

  it("is a no-op, not a refusal, for an interstitial-shaped body over a stored listing", () => {
    const existing = stored();
    const parsed = ingest({ priceEur: null, livingAreaM2: null, rooms: null });
    expect(
      mergeIngest(existing, parsed.listing, parsed.provided, options({ updateOnly: true, latestPrice: 400000, seenPrices: 2 }))
        .kind,
    ).toBe("unchanged");
  });
});
