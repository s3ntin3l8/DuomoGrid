import { describe, expect, it } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import type { Assumptions, DeskListing } from "../../web/src/api";
import { repaymentToTermYears, termYearsToRepayment, trialAssumptions, tryNumbers } from "../../web/src/whatIf";

const saved = DEFAULT_ASSUMPTIONS as unknown as Assumptions;

function row(partial: Partial<ListingInput> = {}): DeskListing {
  const listing = {
    offer: "buy", title: "Home", snippet: "", city: "Darmstadt", state: "HE", propertyType: "apartment", priceEur: 300000,
    livingAreaM2: 80, condoFeeEur: 250, energyClass: "C", leasehold: false, ...partial,
  } as unknown as ListingInput;
  return {
    listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS),
    analysisInputs: { listing, market: {} },
  } as unknown as DeskListing;
}

describe("repayment and term", () => {
  it.each([0, 0.5, 3.6, 7])("are inverses within a month at %s %% interest", (interest) => {
    for (const years of [5, 17.25, 30, 40]) {
      const back = repaymentToTermYears(interest, termYearsToRepayment(interest, years));
      expect(Math.abs(back - years)).toBeLessThan(1 / 12);
    }
  });

  it("takes about 28.6 years at 3.6 percent with 2 percent", () => {
    expect(repaymentToTermYears(3.6, 2)).toBeCloseTo(28.6, 1);
  });

  it("divides 100 by the repayment without interest", () => {
    expect(repaymentToTermYears(0, 4)).toBe(25);
    expect(repaymentToTermYears(3.6, 0)).toBe(Infinity);
  });

  it("matches the monthly payment of loan × (interest + repayment) / 12", () => {
    const trial = { interestPercent: 3.6, repaymentPercent: 2 };
    const analysis = tryNumbers(row(), saved, trial)!;
    expect(Math.abs(analysis.monthlyDebt! - (analysis.loanEur! * 5.6) / 100 / 12)).toBeLessThan(2);
  });
});

describe("a trial", () => {
  it("changes only what it names", () => {
    expect(trialAssumptions(saved, {})).toEqual(saved);
    const equity = trialAssumptions(saved, { equityEur: 90000 });
    expect(equity).toEqual({ ...saved, equityMode: "eur", equityEur: 90000 });
  });

  it("keeps the repayment when only the rate moves, and marks the rate as the owner's", () => {
    const next = trialAssumptions(saved, { interestPercent: 5 });
    expect(next.interestProvenance.source).toBe("user");
    expect(termYearsToRepayment(5, next.termYears)).toBeCloseTo(termYearsToRepayment(saved.interestPercent, saved.termYears), 2);
  });

  it("shortens the fixed period with a term below it", () => {
    const next = trialAssumptions({ ...saved, fixedYears: 25 }, { repaymentPercent: 4 });
    expect(next.termYears).toBeLessThan(25);
    expect(next.fixedYears).toBe(next.termYears);
  });

  it("leaves an unknown amount null", () => {
    const analysis = tryNumbers(row({ state: null, postalCode: null }), saved, { equityEur: 50000 })!;
    expect(analysis.cashToCloseEur).toBeNull();
    expect(analysis.loanEur).toBeNull();
    expect(analysis.monthlyDebt).toBeNull();
    expect(analysis.monthlyTotal).toBeNull();
  });

  it("waits for the detail response", () => {
    expect(tryNumbers({ ...row(), analysisInputs: null }, saved, {})).toBeNull();
  });
});

describe("trialAssumptions special repayment", () => {
  it("replaces the saved figure, 0 included, and leaves the term alone", () => {
    const stored = { ...(DEFAULT_ASSUMPTIONS as unknown as Assumptions), specialRepaymentEurYear: 3000 };
    expect(trialAssumptions(stored, {}).specialRepaymentEurYear).toBe(3000);
    expect(trialAssumptions(stored, { specialRepaymentEurYear: 0 }).specialRepaymentEurYear).toBe(0);
    expect(trialAssumptions(stored, { specialRepaymentEurYear: 8000 })).toEqual({ ...stored, specialRepaymentEurYear: 8000 });
  });
});
