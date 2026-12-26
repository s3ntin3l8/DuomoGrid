import { describe, expect, it } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { maxOffer } from "../../src/domain/max-offer.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

function plot(partial: Record<string, unknown> = {}): ListingInput {
  const parsed = parseIngest({ title: "Plot", offer: "buy", priceEur: 200000, city: "Darmstadt", state: "HE", propertyType: "land", plotAreaM2: 500, ...partial });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.listing;
}

const assumptions = DEFAULT_ASSUMPTIONS;
const market = { nowYear: 2026 };

describe("score of a building plot", () => {
  it.each([
    ["bought", {}],
    ["rented", { offer: "rent", priceEur: 500 }],
  ])("is none for a %s plot, with a verdict that does not read rent", (_, partial) => {
    const result = analyze(plot(partial), assumptions, market);
    expect(result.score).toBeNull();
    expect(result.verdict).toBe("not scored");
  });

  it("has no score price", () => {
    expect(maxOffer(plot(), assumptions, market)?.scorePriceEur).toBeNull();
  });
});
