import { describe, expect, it } from "vitest";
import { costValue, pointsMatter, remainingLife, type CostInput } from "../../../src/domain/valuation/cost.js";
import { valuationOf, type ValuationContext, type ValuationSubject } from "../../../src/domain/valuation/index.js";
import { parseValuation } from "../../../src/domain/valuation/inputs.js";

const subject: ValuationSubject = {
  id: "l1", offer: "buy", propertyType: "house", city: "Musterstadt", priceEur: 600_000, livingAreaM2: 140,
  plotAreaM2: 500, yearBuilt: 2026, condoFeeEur: null, leasehold: false, approximate: false,
};

const figures = {
  landEurPerM2: 400, grossFloorAreaM2: 280, kind: "detached", storeys: 2, cellar: true, attic: "converted",
  standardLevel: 3, rentEurPerM2: 11,
};

function estimate(yearBuilt: number | null, extra: object = {}) {
  const context: ValuationContext = {
    owner: parseValuation(JSON.stringify({ ...figures, ...extra })),
    published: null, constructionCostIndex: 170, rentIndex: null, censusRent: null, saleBand: null, rows: [],
    parkingEur: null, now: new Date("2026-10-01T00:00:00Z"),
  };
  return valuationOf({ ...subject, yearBuilt }, context)!;
}

describe("a new building", () => {
  it.each([2027, 2026, 2018])("built %d has a cost and an income value without points", (year) => {
    const valuation = estimate(year);
    expect(valuation.modernisationPointsNeeded).toBe(false);
    expect(valuation.cost!.value).toBeGreaterThan(0);
    expect(valuation.income!.value).toBeGreaterThan(0);
  });

  it("asks for points from 9 years on", () => {
    const valuation = estimate(2017);
    expect(valuation.modernisationPointsNeeded).toBe(true);
    expect(valuation.cost).toEqual({ value: null, missing: ["modernisationPoints"] });
    expect(valuation.income).toEqual({ value: null, missing: ["remainingLifeYears"] });
  });

  it("is worth the same with and without points", () => {
    const without = estimate(2026);
    const with20 = estimate(2026, { modernisationPoints: 20 });
    expect(with20.cost!.value).toBe(without.cost!.value);
    expect(with20.income!.value).toBe(without.income!.value);
  });

  it("names the year, not the points, when the year is unknown", () => {
    const valuation = estimate(null);
    expect(valuation.modernisationPointsNeeded).toBe(true);
    expect(valuation.cost).toEqual({ value: null, missing: ["age"] });
    expect(valuation.income).toEqual({ value: null, missing: ["remainingLifeYears"] });
  });

  it("reads the table for the age from which the points matter", () => {
    expect([-1, 0, 8].map(pointsMatter)).toEqual([false, false, false]);
    expect([9, 40, 80].map(pointsMatter)).toEqual([true, true, true]);
    expect(remainingLife({ age: 8, modernisationPoints: null })).toBeCloseTo(72, 6);
    expect(remainingLife({ age: 9, modernisationPoints: null })).toBeNull();
  });

  it("still refuses points that are unusable", () => {
    const input = { age: 0, modernisationPoints: 2.5 } as CostInput;
    const result = costValue(input);
    expect(result.value === null && result.missing).toContain("modernisationPoints");
  });
});
