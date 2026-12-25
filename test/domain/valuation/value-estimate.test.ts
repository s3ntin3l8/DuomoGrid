import { describe, expect, it } from "vitest";
import { valuationOf, type ValuationContext, type ValuationSubject } from "../../../src/domain/valuation/index.js";
import { parseValuation } from "../../../src/domain/valuation/inputs.js";

const flat: ValuationSubject = {
  id: "a",
  offer: "buy",
  propertyType: "apartment",
  city: "Testhausen",
  priceEur: 250000,
  livingAreaM2: 100,
  plotAreaM2: null,
  yearBuilt: 2000,
  condoFeeEur: 200,
  leasehold: false,
  approximate: false,
};

function context(band: string, extra: Partial<ValuationContext> = {}): ValuationContext {
  return {
    owner: parseValuation(null),
    published: null,
    censusRent: null,
    constructionCostIndex: null,
    saleBand: { name: "Testhausen", stateName: "Hessen", year: 2025, band, kind: "apartment" },
    rows: [],
    parkingEur: null,
    now: new Date("2030-06-01T00:00:00Z"),
    ...extra,
  };
}

describe("valuationOf with a sale band", () => {
  it.each([
    [250000, 0],
    [180000, -10],
    [330000, 10],
  ])("measures an asking price of %d against the nearer end", (priceEur, percent) => {
    const result = valuationOf({ ...flat, priceEur }, context("2000 bis unter 3000"));
    expect(result).toMatchObject({ lead: "comparison", low: 200000, high: 300000, askingVsLeadPercent: percent });
  });

  it("leaves an open end of the span open", () => {
    expect(valuationOf(flat, context("3000 und mehr"))).toMatchObject({ low: 300000, high: null, askingVsLeadPercent: -16.7 });
  });

  it("adds a parking price to the asking price when the leading value holds it", () => {
    const result = valuationOf(flat, context("2500 bis unter 2600", { parkingEur: 20000 }));
    expect(result).toMatchObject({ low: 270000, high: 280000, askingVsLeadPercent: 0 });
  });

  it("lets the income value lead for a multi-family house", () => {
    const owner = parseValuation(JSON.stringify({ landEurPerM2: 300, rentEurPerM2: 10, yieldPercent: 3, modernisationPoints: 4, homes: 4 }));
    const result = valuationOf({ ...flat, propertyType: "multi", plotAreaM2: 600, condoFeeEur: null }, context("x", { owner }));
    expect(result).toMatchObject({ lead: "income", reason: null, cost: null });
  });

  it("reads an unreadable stored field as null and keeps the rest", () => {
    expect(parseValuation('{"storeys":7,"kind":"end"}')).toMatchObject({ storeys: null, kind: "end" });
    expect(parseValuation("not json").kind).toBeNull();
  });
});
