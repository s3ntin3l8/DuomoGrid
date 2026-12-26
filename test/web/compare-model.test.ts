import { describe, expect, it } from "vitest";
import { bestOf, compareVerdict, type CompareColumn } from "../../web/src/compareModel";

const column = (name: string, monthlyEur: number | null, score: number | null = null, more: Partial<CompareColumn> = {}): CompareColumn => ({
  id: name, name, rent: false, score, monthlyEur, knownEur: monthlyEur, ...more,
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

describe("bestOf", () => {
  it("marks no unknown value, and nothing when the known ones are equal or alone", () => {
    expect(bestOf([2, null, 1, 1], "min")).toEqual([false, false, true, true]);
    expect(bestOf([2, 2, null], "min")).toEqual([false, false, false]);
    expect(bestOf([5, null], "max")).toEqual([false, false]);
  });
});
