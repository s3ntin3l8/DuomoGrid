import { describe, expect, it } from "vitest";
import {
  correctionsAfterPatch,
  correctionsAfterSave,
  parseCorrections,
  serializeCorrections,
} from "../../src/domain/corrections.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { mergeIngest, type MergeExisting, type MergeOptions } from "../../src/domain/merge.js";

const exact = { latitude: 48.1, longitude: 11.5, locationPrecision: "exact" as const };
const approximate = { ...exact, locationPrecision: "approximate" as const };

describe("parseCorrections", () => {
  it("reads an unreadable column or entry as no correction", () => {
    for (const json of [null, undefined, "", "{", "[]", "3", "null"]) expect(parseCorrections(json)).toEqual({});
    const json = JSON.stringify({
      livingAreaM2: { portal: 82 },
      rooms: { portal: "3" },
      city: { portal: 4 },
      yearBuilt: {},
      district: null,
      priceEur: { portal: 1 },
      point: { portal: { latitude: "48", longitude: 11 } },
    });
    expect(parseCorrections(json)).toEqual({ livingAreaM2: { portal: 82 } });
    expect(parseCorrections(JSON.stringify({ point: { portal: null } }))).toEqual({ point: { portal: null } });
  });

  it("stores nothing for no corrections", () => {
    expect(serializeCorrections({})).toBeNull();
  });
});

describe("correctionsAfterPatch", () => {
  it("remembers the first value, keeps it and drops the entry on the way back", () => {
    const first = correctionsAfterPatch({}, { livingAreaM2: 82 }, { livingAreaM2: 84 }).corrections;
    expect(first).toEqual({ livingAreaM2: { portal: 82 } });
    const second = correctionsAfterPatch(first, { livingAreaM2: 84 }, { livingAreaM2: 90 }).corrections;
    expect(second).toEqual({ livingAreaM2: { portal: 82 } });
    expect(correctionsAfterPatch(second, { livingAreaM2: 90 }, { livingAreaM2: 82 }).corrections).toEqual({});
  });

  it("makes no entry for an unchanged value", () => {
    expect(correctionsAfterPatch({}, { city: "Ulm", ...exact }, { city: "Ulm", ...exact }).corrections).toEqual({});
  });

  it("restores the precision when the point goes back within the tolerance", () => {
    const moved = correctionsAfterPatch({}, approximate, { ...exact, latitude: 48.2 }).corrections;
    expect(moved).toEqual({ point: { portal: approximate } });
    const back = correctionsAfterPatch(moved, { ...exact, latitude: 48.2 }, { ...exact, latitude: 48.1 + 1e-10 });
    expect(back).toEqual({ corrections: {}, restoredPrecision: "approximate" });
  });

  it("makes an entry for a cleared point", () => {
    const cleared = correctionsAfterPatch({}, exact, { latitude: null, longitude: null }).corrections;
    expect(cleared).toEqual({ point: { portal: exact } });
  });
});

describe("correctionsAfterSave", () => {
  const stored = { livingAreaM2: { portal: 82 } };
  const current = { livingAreaM2: 84 };

  it("holds the fact and takes the save's value as the portal's", () => {
    const result = correctionsAfterSave(stored, current, { livingAreaM2: 90 });
    expect(result.corrections).toEqual({ livingAreaM2: { portal: 90 } });
    expect([...result.held]).toEqual(["livingAreaM2"]);
  });

  it("keeps the portal's value when the save states none", () => {
    expect(correctionsAfterSave(stored, current, { livingAreaM2: null }).corrections).toEqual(stored);
    expect(correctionsAfterSave(stored, current, {}).corrections).toEqual(stored);
    const texts = { city: { portal: "Ulm" }, propertyType: { portal: "apartment" } };
    const result = correctionsAfterSave(texts, { city: "Ulm", propertyType: "other" }, { city: "", propertyType: "other" });
    expect(result.corrections).toEqual(texts);
    expect(result.held.size).toBe(2);
  });

  it("drops the entry when the save states the correction", () => {
    const result = correctionsAfterSave(stored, current, { livingAreaM2: 84 });
    expect(result.corrections).toEqual({});
    expect(result.held.size).toBe(0);
  });
});

function saved(body: Record<string, unknown>) {
  const parsed = parseIngest({ title: "Home", externalId: "c-1", priceEur: 300000, livingAreaM2: 82, ...body });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed;
}

function stored(overrides: Partial<MergeExisting>): MergeExisting {
  return {
    id: "listing-1",
    offer: "buy",
    latitude: null,
    longitude: null,
    locationPrecision: null,
    street: null,
    condoFeeEur: null,
    commissionPercent: null,
    commissionText: null,
    correctionsJson: null,
    ...overrides,
  } as MergeExisting;
}

const options: MergeOptions = {
  updateOnly: false,
  latestPrice: 300000,
  seenPrices: 1,
  now: "2026-12-03T10:00:00.000Z",
  newId: "new-id",
};

function merge(existing: MergeExisting, body: Record<string, unknown>, extra: Partial<MergeOptions> = {}) {
  const parsed = saved(body);
  const result = mergeIngest(existing, parsed.listing, parsed.provided, { ...options, ...extra });
  if (result.kind !== "update") throw new Error(`expected an update, got ${result.kind}`);
  return result;
}

describe("mergeIngest with corrections", () => {
  it("writes no column for a listing without corrections", () => {
    for (const correctionsJson of [null, "{broken"]) {
      const { row } = merge(stored({ livingAreaM2: 84, correctionsJson }), {});
      expect(row).not.toHaveProperty("correctionsJson");
      expect(row.livingAreaM2).toBe(82);
    }
  });

  it("keeps the commission text empty while the percentage is corrected", () => {
    const existing = stored({ commissionPercent: 2, correctionsJson: JSON.stringify({ commissionPercent: { portal: 3.57 } }) });
    const { row } = merge(existing, { provisionPercent: 3, provisionText: "3 % plus VAT" });
    expect(row).toMatchObject({ commissionPercent: 2, commissionText: null });
    expect(parseCorrections(row.correctionsJson)).toEqual({ commissionPercent: { portal: 3 } });
  });

  it("records the kept condo fee on a new observation", () => {
    const existing = stored({ condoFeeEur: null, correctionsJson: JSON.stringify({ condoFeeEur: { portal: 250 } }) });
    const result = merge(existing, { priceEur: 310000, hausgeldEur: 280 });
    expect(result.row.condoFeeEur).toBeNull();
    expect(result.observation).toMatchObject({ priceEur: 310000, condoFeeEur: null });
  });

  it("keeps a moved point and what was looked up for it", () => {
    const existing = stored({
      ...exact,
      latitude: 48.2,
      brwStatus: "none",
      correctionsJson: JSON.stringify({ point: { portal: exact } }),
    });
    for (const body of [exact, approximate, { ...exact, latitude: 48.3 }]) {
      const { row } = merge(existing, body);
      expect(row).toMatchObject({ latitude: 48.2, locationPrecision: "exact", brwStatus: "none" });
      expect(row).not.toHaveProperty("floodStatus");
      expect(row).not.toHaveProperty("heritageJson");
    }
  });

  it("keeps a cleared point cleared", () => {
    const existing = stored({ brwStatus: "none", correctionsJson: JSON.stringify({ point: { portal: exact } }) });
    const { row } = merge(existing, exact);
    expect(row).toMatchObject({ latitude: null, longitude: null, locationPrecision: null });
    expect(row).not.toHaveProperty("floodStatus");
  });

  it("leaves the entries alone on a price check", () => {
    const existing = stored({ livingAreaM2: 84, correctionsJson: JSON.stringify({ livingAreaM2: { portal: 82 } }) });
    const { row } = merge(existing, { priceEur: 310000, livingAreaM2: 84 }, { updateOnly: true });
    expect(row).not.toHaveProperty("correctionsJson");
    expect(row).not.toHaveProperty("livingAreaM2");
  });
});
