import { describe, expect, it } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";
import type { DeskListing, Flag } from "../../web/src/api";
import { bestOf, compareVerdict, monthlyOf, openPoints, rentOrBuy, runningOf, type CompareColumn } from "../../web/src/compareModel";

const column = (name: string, monthlyEur: number | null, score: number | null = null, more: Partial<CompareColumn> = {}): CompareColumn => ({
  id: name, name, rent: false, score, monthlyEur, knownEur: monthlyEur, ownShareEur: null, ...more,
});

describe("compareVerdict", () => {
  it("names the one that fits, and how far the best-scored one is over", () => {
    expect(compareVerdict([column("Flat", 1623, 72), column("House", 2410, 81), column("Altbau", 2790, 58)], 1650)).toBe(
      "Only Flat fits your €1,650 limit. House scores highest but is €760 over.",
    );
  });

  it("says when none fits", () => {
    expect(compareVerdict([column("Flat", 1800, 72), column("House", 2410, 81)], 1650)).toBe(
      "None of them fits your €1,650 limit. House scores highest but is €760 over.",
    );
  });

  it("says when all fit", () => {
    expect(compareVerdict([column("Flat", 1500, 72), column("House", 1600, 81)], 1650)).toBe("All 2 fit your €1,650 limit. House scores highest.");
  });

  it("names the lowest monthly cost without a limit", () => {
    expect(compareVerdict([column("Flat", 1623, 72), column("House", 2410, 81)], null)).toBe("Flat costs least each month: €1,623.");
  });

  it("compares the monthly cost only when a rental is among them", () => {
    const rental = column("Rental", 1100, null, { rent: true });
    expect(compareVerdict([column("House", 2410, 81), column("Flat", 1900, 90), rental], 1650)).toBe("Only Rental fits your €1,650 limit.");
    expect(compareVerdict([column("House", 2410, 81), rental], 1000)).toBe("None of them fits your €1,000 limit. Rental comes closest, €100 over.");
  });

  it("names an unknown monthly cost and never ranks it as the cheapest", () => {
    const open = column("Open", null, 90, { knownEur: 200 });
    expect(compareVerdict([open, column("Flat", 1623, 72), column("House", 2410, 81)], null)).toBe(
      "Flat costs least each month: €1,623. The monthly cost of Open is not known.",
    );
    expect(compareVerdict([open, column("Flat", 1623, 72)], 1650)).toBe(
      "Flat fits your €1,650 limit. Open scores highest. The monthly cost of Open is not known.",
    );
    expect(compareVerdict([open, column("House", 2410, 81)], 1650)).toBe(
      "None is known to fit your €1,650 limit. Open scores highest. The monthly cost of Open is not known.",
    );
  });

  it("counts a known part over the limit as over it", () => {
    expect(compareVerdict([column("Open", null, 90, { knownEur: 1800 }), column("Flat", 1600, 72)], 1650)).toBe(
      "Only Flat fits your €1,650 limit. Open scores highest but is at least €150 over.",
    );
  });
});

describe("compareVerdict with a multi-family house", () => {
  const multi = (share: number) => column("Block", 3000, 72, { ownShareEur: share });

  it("sets the owner's share against the limit, not the whole cost", () => {
    expect(compareVerdict([multi(500)], 2000)).toBe("Block fits your €2,000 limit.");
  });

  it("counts a share over the limit as over it", () => {
    expect(compareVerdict([multi(2100), column("Flat", 1600, 60)], 2000)).toBe(
      "Only Flat fits your €2,000 limit. Block scores highest but is €100 over.",
    );
  });

  it("compares the whole cost without a limit", () => {
    expect(compareVerdict([multi(500), column("Flat", 1600, 60)], null)).toBe("Flat costs least each month: €1,600.");
  });
});

describe("bestOf", () => {
  it("marks no unknown value, and nothing when the known ones are equal or alone", () => {
    expect(bestOf([2, null, 1, 1], "min")).toEqual([false, false, true, true]);
    expect(bestOf([2, 2, null], "min")).toEqual([false, false, false]);
    expect(bestOf([5, null], "max")).toEqual([false, false]);
  });
});

describe("a listing's month", () => {
  const listed = (listing: object, analysis: object = {}, more: object = {}) =>
    ({ listing: { offer: "buy", propertyType: "apartment", condoFeeEur: 300, ...listing }, analysis: { flags: [], ...analysis }, ...more }) as unknown as DeskListing;

  it("takes a rental's warm rent, and knows at least its cold rent", () => {
    expect(monthlyOf(listed({ offer: "rent", warmRentEur: null, coldRentEur: null, priceEur: 800 }))).toEqual({ total: null, known: 800 });
    expect(runningOf(listed({ offer: "rent" }))).toEqual({ value: null, partial: false });
  });

  it("does not take an unstated ground rent as zero", () => {
    // A list row: the lease was read from the description, so only the analysis knows of it.
    const row = listed({ leasehold: false }, { monthlyTotal: 1500, monthlyPartial: null, monthlyRunning: null, monthlyHeating: 100, monthlyCondoFee: 300, monthlyGroundRent: 0 });
    expect(monthlyOf(row)).toEqual({ total: null, known: 1500 });
    expect(runningOf(row)).toEqual({ value: 400, partial: true });
  });

  it("counts a house's own upkeep where there is no condo fee", () => {
    const row = listed(
      { propertyType: "house", condoFeeEur: null },
      { monthlyHeating: 100, monthlyCondoFee: 0, monthlyGroundRent: 0, monthlyMaintenance: 80, monthlyInsurance: 40, monthlyPropertyTax: 30, monthlyRunning: 150 },
    );
    expect(runningOf(row)).toEqual({ value: 250, partial: false });
    expect(runningOf(listed({}, {}))).toEqual({ value: null, partial: true });
  });

  it("keeps a Hausgeld read from the description on a list row, whose listing does not hold it", () => {
    const row = listed(
      { propertyType: "house", condoFeeEur: null },
      { monthlyHeating: 100, monthlyCondoFee: 310, monthlyGroundRent: 0, monthlyMaintenance: null, monthlyInsurance: null, monthlyPropertyTax: 40, monthlyRunning: 350 },
    );
    expect(runningOf(row)).toEqual({ value: 450, partial: false });
  });

  it("lists the gravest open points first", () => {
    const flags = [{ severity: "warn", title: "b" }, { severity: "good", title: "c" }, { severity: "bad", title: "a" }] as unknown as Flag[];
    expect(openPoints(flags).map((flag) => flag.title)).toEqual(["a", "b"]);
  });

  it("answers rent or buy from the server, and runs it again only with what a trial needs", () => {
    const horizon = { horizonYears: 10, buyAdvantageEur: -5 };
    const row = listed({}, {}, { rentComparison: { horizon, medianColdRentEur: null } });
    expect(rentOrBuy(row, null)).toEqual({ years: 10, buying: false });
    expect(rentOrBuy(row, DEFAULT_ASSUMPTIONS)).toBeNull();
    expect(rentOrBuy(listed({}, {}, { rentComparison: null }), null)).toBeNull();

    const bought = listed({}, { cashToCloseEur: 330000, extraEur: 30000, loanEur: 250000, monthlyRunning: 300 }, { rentComparison: { horizon, medianColdRentEur: 1200 } });
    expect(rentOrBuy(bought, DEFAULT_ASSUMPTIONS)?.years).toBe(DEFAULT_ASSUMPTIONS.horizonYears);
  });
});

describe("compareVerdict at the edges", () => {
  it("speaks of a single column", () => {
    expect(compareVerdict([column("Flat", 1500, 72)], 1650)).toBe("Flat fits your €1,650 limit.");
    expect(compareVerdict([column("Flat", 1500, 72)], null)).toBe("Flat costs €1,500 each month.");
    expect(compareVerdict([column("Open", null)], null)).toBe("The monthly cost of Open is not known.");
  });
});

describe("compareVerdict with nothing to rank", () => {
  it("claims nothing while every month is unknown", () => {
    expect(compareVerdict([column("Open", null), column("Other", null)], 1650)).toBe("The monthly cost of Open and Other is not known.");
  });

  it("names no closest one when the rental is only known to be over the limit", () => {
    const rental = column("Rental", null, null, { rent: true, knownEur: 1800 });
    expect(compareVerdict([rental], 1650)).toBe("None of them fits your €1,650 limit. The monthly cost of Rental is not known.");
  });

  it("calls no rental the closest while another may be closer", () => {
    const open = column("A", null, null, { rent: true, knownEur: 1700 });
    expect(compareVerdict([open, column("B", 2000, null, { rent: true })], 1650)).toBe(
      "None of them fits your €1,650 limit. The monthly cost of A is not known.",
    );
  });

  it("marks the largest value", () => {
    expect(bestOf([1, 2], "max")).toEqual([false, true]);
  });
});
