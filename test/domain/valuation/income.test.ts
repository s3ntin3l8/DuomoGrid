import { describe, expect, it } from "vitest";
import { incomeValue, type IncomeInput, type IncomeMissing } from "../../../src/domain/valuation/income.js";

const HOUSE: IncomeInput = {
  propertyType: "house",
  livingAreaM2: 140,
  rentEurPerM2: 10,
  parkingRentEur: null,
  landValueEur: 200_000,
  landValueEurPerM2: 400,
  yieldPercent: null,
  remainingLifeYears: 55,
  homes: null,
};

function ok(input: IncomeInput) {
  const result = incomeValue(input);
  if (result.value == null) throw new Error(`missing ${result.missing.join(", ")}`);
  return result;
}

describe("income value", () => {
  it("shows every step for a house", () => {
    const result = ok(HOUSE);
    expect(result).toMatchObject({
      value: 483_000,
      grossRentEur: 16_800,
      costs: { year: 2021, administrationEur: 298, upkeepEur: 1638, rentLossEur: 336, totalEur: 2272 },
      netRentEur: 14_528,
      yieldPercent: 2.5,
      yieldBasis: "bewg",
      landValueEur: 200_000,
      landReturnEur: 5000,
      buildingNetRentEur: 9528,
      remainingLifeYears: 55,
      landReturnNotCovered: false,
    });
    expect(result.annuityFactor).toBeCloseTo(29.714, 4);
    expect(result.buildingValueEur).toBeCloseTo(9528 * 29.714, -1);
  });

  it("adds the parking rent to the gross rent", () => {
    expect(ok({ ...HOUSE, parkingRentEur: 50 }).grossRentEur).toBe(17_400);
  });

  it.each([
    [500, 2.5],
    [599, 2.5],
    [600, 2.4],
    [1500, 1.5],
    [4000, 1.5],
  ])("takes the house yield at %i EUR/m2 of land as %f", (landValueEurPerM2, expected) => {
    expect(ok({ ...HOUSE, landValueEurPerM2 }).yieldPercent).toBe(expected);
  });

  it.each([
    [2000, 3],
    [2099, 3],
    [2100, 2.9],
    [3000, 2],
    [6000, 2],
  ])("takes the apartment yield at %i EUR/m2 of land as %f", (landValueEurPerM2, expected) => {
    expect(ok({ ...HOUSE, propertyType: "apartment", landValueEurPerM2 }).yieldPercent).toBe(expected);
  });

  it("charges an apartment its own administration cost", () => {
    expect(ok({ ...HOUSE, propertyType: "apartment" }).costs.administrationEur).toBe(357);
  });

  it("prefers the owner's yield and needs no land value per m2 then", () => {
    expect(ok({ ...HOUSE, yieldPercent: 3.5, landValueEurPerM2: null })).toMatchObject({ yieldPercent: 3.5, yieldBasis: "owner" });
  });

  it("charges a multi-family house per home, at the owner's yield", () => {
    expect(ok({ ...HOUSE, propertyType: "multi", yieldPercent: 4, homes: 3 }).costs.administrationEur).toBe(894);
  });

  it("says when the rent does not cover the return on the land", () => {
    const result = ok({ ...HOUSE, landValueEur: 1_000_000 });
    expect(result.landReturnNotCovered).toBe(true);
    expect(result.buildingValueEur).toBeLessThan(0);
    expect(result.value).toBeGreaterThan(0);
    expect(result.value).toBeLessThan(1_000_000);
  });

  it("never goes below zero", () => {
    expect(ok({ ...HOUSE, rentEurPerM2: 0.1, landValueEur: 10_000, yieldPercent: 50, livingAreaM2: 5000 }).value).toBe(0);
  });

  it.each<IncomeMissing>(["livingAreaM2", "rentEurPerM2", "landValueEur", "landValueEurPerM2", "remainingLifeYears"])(
    "names %s when it alone is missing",
    (name) => {
      expect(incomeValue({ ...HOUSE, [name]: null })).toEqual({ value: null, missing: [name] });
    },
  );

  it.each<IncomeMissing>(["yieldPercent", "homes"])("has no fallback for a multi without %s", (name) => {
    const multi: IncomeInput = { ...HOUSE, propertyType: "multi", yieldPercent: 4, homes: 3 };
    expect(incomeValue({ ...multi, [name]: null })).toEqual({ value: null, missing: [name] });
  });

  it("values only homes", () => {
    expect(incomeValue({ ...HOUSE, propertyType: "land", yieldPercent: 3 })).toEqual({ value: null, missing: ["propertyType"] });
  });
});
