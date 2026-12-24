import { describe, expect, it } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

function listing(partial: Record<string, unknown>): ListingInput {
  const parsed = parseIngest({ title: "Listing", offer: "buy", priceEur: 300000, city: "Darmstadt", state: "HE", ...partial });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.listing;
}

const run = (partial: Record<string, unknown>) => analyze(listing(partial), DEFAULT_ASSUMPTIONS, { nowYear: 2026 });
const data = (partial: Record<string, unknown>) => {
  const part = run(partial).subscores.find((item) => item.key === "data");
  return [part?.score, part?.note];
};

const plot = { propertyType: "land", plotAreaM2: 500 };
const complete = { livingAreaM2: 80, rooms: 3, yearBuilt: 2000, energyClass: "C", heating: "Gas" };

describe("data subscore of a building plot", () => {
  it("is full for a plot with price, plot area, city and a known state", () => {
    expect(data(plot)).toEqual([100, "4 of 4 core fields are present"]);
  });

  it("misses the plot area, even when a living area is stated", () => {
    expect(data({ propertyType: "land" })).toEqual([75, "3 of 4 core fields are present"]);
    expect(data({ propertyType: "land", livingAreaM2: 120 })).toEqual([75, "3 of 4 core fields are present"]);
  });

  it("does not count fields that cannot apply to a plot", () => {
    expect(data({ ...plot, ...complete })).toEqual([100, "4 of 4 core fields are present"]);
  });

  it("leaves a rental plot without a score", () => {
    const result = run({ ...plot, offer: "rent", priceEur: 500 });
    expect(result.score).toBeNull();
    expect(data({ ...plot, offer: "rent", priceEur: 500 })).toEqual([100, "4 of 4 core fields are present"]);
  });
});

describe("data subscore of a home", () => {
  it.each(["apartment", "house"])("keeps eight checks for a %s", (propertyType) => {
    expect(data({ propertyType, ...complete })).toEqual([100, "8 of 8 core fields are present"]);
    expect(data({ propertyType })).toEqual([38, "3 of 8 core fields are present"]);
    expect(data({ propertyType, plotAreaM2: 500 })).toEqual([50, "4 of 8 core fields are present"]);
  });

  it.each([
    ["apartment", 73],
    ["house", 63],
  ])("keeps the score of a complete %s", (propertyType, score) => {
    expect(run({ propertyType, ...complete }).score).toBe(score);
  });
});
