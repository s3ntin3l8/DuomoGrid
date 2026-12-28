import { describe, expect, it } from "vitest";
import { normalizeAssumptions } from "../../src/domain/assumptions.js";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

describe("normalizeAssumptions house upkeep", () => {
  it("fills the defaults for a row saved before these fields existed", () => {
    const old = normalizeAssumptions({ interestPercent: 4 });
    expect(old.interestPercent).toBe(4);
    expect(old.maintenanceEurPerM2Year).toBe(DEFAULT_ASSUMPTIONS.maintenanceEurPerM2Year);
    expect(old.propertyTaxEurYear).toBe(DEFAULT_ASSUMPTIONS.propertyTaxEurYear);
    expect(old.insuranceEurPerM2Year).toBe(DEFAULT_ASSUMPTIONS.insuranceEurPerM2Year);
    expect(old.apartmentPropertyTaxEurYear).toBe(250);
  });

  it("accepts numbers and numeric strings, and keeps zero", () => {
    const next = normalizeAssumptions({ maintenanceEurPerM2Year: "12.5", propertyTaxEurYear: 0, insuranceEurPerM2Year: 3 });
    expect([next.maintenanceEurPerM2Year, next.propertyTaxEurYear, next.insuranceEurPerM2Year]).toEqual([12.5, 0, 3]);
  });

  it("keeps a flat's property tax of 0 or more and reads a negative one as the default", () => {
    expect(normalizeAssumptions({ apartmentPropertyTaxEurYear: "180" }).apartmentPropertyTaxEurYear).toBe(180);
    expect(normalizeAssumptions({ apartmentPropertyTaxEurYear: 0 }).apartmentPropertyTaxEurYear).toBe(0);
    expect(normalizeAssumptions({ apartmentPropertyTaxEurYear: -1 }).apartmentPropertyTaxEurYear).toBe(250);
  });

  it("never lets a cost go negative", () => {
    const next = normalizeAssumptions({ maintenanceEurPerM2Year: -5, propertyTaxEurYear: "-1", insuranceEurPerM2Year: "abc" });
    expect([next.maintenanceEurPerM2Year, next.propertyTaxEurYear, next.insuranceEurPerM2Year]).toEqual([10, 450, 2.5]);
  });
});

describe("normalizeAssumptions specialRepaymentEurYear", () => {
  it("is 0 for a row or named set saved before the field existed", () => {
    expect(normalizeAssumptions({ interestPercent: 4 }).specialRepaymentEurYear).toBe(0);
  });

  it("accepts 0 and more, and reads anything else as 0", () => {
    expect(normalizeAssumptions({ specialRepaymentEurYear: 5000 }).specialRepaymentEurYear).toBe(5000);
    expect(normalizeAssumptions({ specialRepaymentEurYear: "2500" }).specialRepaymentEurYear).toBe(2500);
    for (const value of [-1, "abc", null]) expect(normalizeAssumptions({ specialRepaymentEurYear: value }).specialRepaymentEurYear).toBe(0);
  });
});

describe("normalizeAssumptions targets by property type", () => {
  const none = { apartment: null, house: null, multi: null };

  it("reads all three as null for a row saved before they existed", () => {
    expect(normalizeAssumptions({ targetEurPerM2: 4000 }).targetEurPerM2ByType).toEqual(none);
    expect(normalizeAssumptions({ targetEurPerM2ByType: "4000" }).targetEurPerM2ByType).toEqual(none);
  });

  it("keeps a positive number and reads anything else as null", () => {
    expect(normalizeAssumptions({ targetEurPerM2ByType: { apartment: "5000", house: 3200, multi: 2100 } }).targetEurPerM2ByType).toEqual({
      apartment: 5000,
      house: 3200,
      multi: 2100,
    });
    expect(normalizeAssumptions({ targetEurPerM2ByType: { apartment: 0, house: -1, multi: "abc", land: 100 } }).targetEurPerM2ByType).toEqual(none);
  });
});

describe("normalizeAssumptions second loan", () => {
  const read = (body: unknown) => {
    const next = normalizeAssumptions(body);
    return [next.secondLoanEur, next.secondLoanInterestPercent, next.secondLoanTermYears, next.secondLoanLabel];
  };

  it("is none for a row or named set saved before the fields existed", () => {
    expect(read({ interestPercent: 4 })).toEqual([null, 2, 20, null]);
  });

  it("keeps sound values and falls back for the rest", () => {
    expect(read({ secondLoanEur: "100000", secondLoanInterestPercent: 0, secondLoanTermYears: 12, secondLoanLabel: "  KfW 300 " })).toEqual([100000, 0, 12, "KfW 300"]);
    expect(read({ secondLoanEur: -1, secondLoanInterestPercent: -1, secondLoanTermYears: 0, secondLoanLabel: "   " })).toEqual([null, 2, 20, null]);
    expect(read({ secondLoanLabel: "x".repeat(60) })[3]).toBe("x".repeat(40));
  });
});

describe("normalizeAssumptions net income and savings", () => {
  const read = (body: unknown) => {
    const next = normalizeAssumptions(body);
    return [next.netIncomeEurMonth, next.savingsEur];
  };

  it("is none unless it is a positive number", () => {
    expect(read({})).toEqual([null, null]);
    expect(read({ netIncomeEurMonth: 0, savingsEur: -5 })).toEqual([null, null]);
    expect(read({ netIncomeEurMonth: "abc", savingsEur: "" })).toEqual([null, null]);
    expect(read({ netIncomeEurMonth: "5200", savingsEur: 80000 })).toEqual([5200, 80000]);
  });
});
