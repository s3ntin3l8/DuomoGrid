import { describe, expect, it } from "vitest";
import { rentAgainstBuy, type CohortRow } from "../../src/domain/compare.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

const listing = parseIngest({
  sourceUrl: "https://example.test/rental",
  title: "Rental",
  offer: "rent",
  propertyType: "apartment",
  city: "Darmstadt",
  state: "HE",
  livingAreaM2: 60,
  priceEur: 800,
}).listing;

const rental: CohortRow = { offer: "rent", city: "Darmstadt", propertyType: "apartment", livingAreaM2: 60, priceEur: 800, coldRentEur: 800 };
const sale = (priceEur: number | null, livingAreaM2: number | null = 60, over: Partial<CohortRow> = {}): CohortRow => ({
  offer: "buy",
  city: "Darmstadt",
  propertyType: "apartment",
  livingAreaM2,
  priceEur,
  coldRentEur: null,
  condoFeeEur: 240,
  ...over,
});

const compare = (rows: CohortRow[], over: Partial<CohortRow> = {}, home = listing) =>
  rentAgainstBuy({ ...rental, ...over, purchase: null, home: { listing: home, nowYear: 2026 } }, rows, DEFAULT_ASSUMPTIONS);

describe("a rental against buying a similar home", () => {
  it("prices the similar home from the median of the saved purchases and runs the comparison", () => {
    const result = compare([
      sale(180000),
      sale(210000, 70),
      sale(300000, 75),
      sale(900000, 120), // not a similar size
      sale(900000, 60, { city: "Mainz" }),
      sale(900000, 60, { propertyType: "house" }),
      sale(null),
      sale(900000, null),
    ]);
    // Per m²: 3000, 3000, 4000.
    expect(result?.similarHome).toMatchObject({ saleCount: 3, medianEurPerM2: 3000, priceEur: 180000, coldRentEur: 800 });
    expect(result?.rentCount).toBe(0);
    expect(result?.medianColdRentEur).toBeNull();
    expect(result?.horizon?.horizonYears).toBe(DEFAULT_ASSUMPTIONS.horizonYears);
    // The default equity of 20 % of the price.
    expect(result!.similarHome!.cashTiedUpEur).toBe(36000);
    // The loan and the sample's Hausgeld of 4 EUR/m², no heating.
    expect(result!.similarHome!.monthlyEur).toBeGreaterThan(240);
  });

  it("is null without a sample, a living area or a rent", () => {
    expect(compare([])).toBeNull();
    expect(compare([sale(900000, 120)])).toBeNull();
    expect(compare([sale(180000)], { livingAreaM2: null })).toBeNull();
    expect(compare([sale(180000)], { priceEur: null, coldRentEur: null })).toBeNull();
    expect(compare([sale(180000)], { city: "" })).toBeNull();
  });

  it("is null for a flat whose sample states no Hausgeld, and uses the upkeep for a house", () => {
    expect(compare([sale(180000, 60, { condoFeeEur: null })])).toBeNull();
    const house = compare([sale(180000, 60, { propertyType: "house", condoFeeEur: null })], { propertyType: "house" }, { ...listing, propertyType: "house" });
    expect(house?.similarHome?.priceEur).toBe(180000);
  });
});
