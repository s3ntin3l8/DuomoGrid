import { describe, expect, it } from "vitest";
import { comparisonValue, type ComparisonInput } from "../../../src/domain/valuation/comparison.js";
import type { DistrictSaleBand } from "../../../src/domain/district-band.js";

const SUBJECT = { id: 1, city: "Musterstadt", propertyType: "house" as const, livingAreaM2: 140 };

function band(text: string, kind: DistrictSaleBand["kind"] = "house"): DistrictSaleBand {
  return { name: "Musterkreis", stateName: "Bayern", year: 2024, band: text, kind, group: kind === "house" ? "detached" : "apartment" };
}

function row(id: number, eurPerM2: number): ComparisonInput["rows"][number] {
  return { id, offer: "buy", city: "Musterstadt", propertyType: "house", livingAreaM2: 100, priceEur: eurPerM2 * 100, coldRentEur: null };
}

const EMPTY: ComparisonInput = { subject: SUBJECT, ownerEurPerM2: null, saleBand: null, rows: [], parkingEur: null };

describe("comparison value", () => {
  it("uses the owner's figure first and adds the parking price", () => {
    const input = { ...EMPTY, ownerEurPerM2: 3000, saleBand: band("2500 bis unter 3000"), parkingEur: 15_000 };
    expect(comparisonValue(input)).toEqual({
      basis: "owner",
      value: 435_000,
      eurPerM2: 3000,
      livingAreaM2: 140,
      homeEur: 420_000,
      parkingEur: 15_000,
    });
  });

  it("gives a sale band as low and high", () => {
    expect(comparisonValue({ ...EMPTY, saleBand: band("2500 bis unter 3000") })).toMatchObject({
      basis: "salePrices",
      value: { low: 350_000, high: 420_000 },
      eurPerM2: { low: 2500, high: 3000 },
      homeEur: { low: 350_000, high: 420_000 },
    });
  });

  it("leaves an open end null", () => {
    expect(comparisonValue({ ...EMPTY, saleBand: band("3800 und mehr") })).toMatchObject({ value: { low: 532_000, high: null } });
    expect(comparisonValue({ ...EMPTY, saleBand: band("bis unter 2000"), parkingEur: 10_000 })).toMatchObject({
      value: { low: null, high: 290_000 },
    });
  });

  it("takes the median of three saved asking prices, rounded to 1,000", () => {
    const rows = [row(2, 3000), row(3, 3111), row(4, 4000)];
    expect(comparisonValue({ ...EMPTY, rows })).toMatchObject({ basis: "askingPrices", count: 3, eurPerM2: 3111, value: 436_000 });
  });

  it("needs three listings and leaves out the home itself", () => {
    const rows = [row(1, 9000), row(2, 3000), row(3, 3000)];
    expect(comparisonValue({ ...EMPTY, rows })).toEqual({ value: null, missing: ["eurPerM2"] });
    expect(comparisonValue({ ...EMPTY, rows: [...rows, row(4, 3000)] })).toMatchObject({ count: 3, eurPerM2: 3000 });
  });

  it("ignores saved rentals", () => {
    const rows = [row(2, 3000), row(3, 3000), { ...row(4, 10), offer: "rent" as const }];
    expect(comparisonValue({ ...EMPTY, rows }).value).toBeNull();
  });

  it("skips a band for the other kind of home or one it cannot read", () => {
    expect(comparisonValue({ ...EMPTY, saleBand: band("2500 bis unter 3000", "apartment") }).value).toBeNull();
    expect(comparisonValue({ ...EMPTY, saleBand: band("auf Anfrage") }).value).toBeNull();
  });

  it("names each missing input", () => {
    expect(comparisonValue({ ...EMPTY, ownerEurPerM2: 3000, subject: { ...SUBJECT, livingAreaM2: null } })).toEqual({
      value: null,
      missing: ["livingAreaM2"],
    });
    expect(comparisonValue(EMPTY)).toEqual({ value: null, missing: ["eurPerM2"] });
  });
});
