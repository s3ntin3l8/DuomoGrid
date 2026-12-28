import { describe, expect, it } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { purchaseOf, rentAgainstBuy } from "../../src/domain/compare.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { maxOffer } from "../../src/domain/max-offer.js";
import { readRenovation } from "../../src/domain/renovation.js";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

const parsed = parseIngest({
  v: 1,
  title: "Flat",
  offer: "buy",
  priceEur: 400000,
  livingAreaM2: 80,
  city: "Frankfurt",
  state: "HE",
  propertyType: "apartment",
  condoFeeEur: 300,
  energyClass: "C",
});
if (!parsed.ok) throw new Error("fixture");
const listing = parsed.listing;
const model = { ...DEFAULT_ASSUMPTIONS, equityMode: "percent" as const, equityPercent: 20, monthlyBudgetEur: 2500 };
const costs = (analysis: ReturnType<typeof analyze>) => analysis.subscores.find((part) => part.key === "costs")?.score;
const budget = (analysis: ReturnType<typeof analyze>) => analysis.subscores.find((part) => part.key === "budget")!.score;

describe("renovation budget", () => {
  const without = analyze(listing, model);
  const withWorks = analyze(listing, model, { worksEur: 50000 });

  it("adds exactly the budget to cash to close and the loan, and to no fee", () => {
    expect(without.loanEur).toBeGreaterThan(0);
    expect(withWorks.worksEur).toBe(50000);
    expect(withWorks.cashToCloseEur).toBe(without.cashToCloseEur! + 50000);
    expect(withWorks.loanEur).toBe(without.loanEur! + 50000);
    for (const key of ["transferTaxEur", "notaryEur", "registerEur", "commissionEur", "extraEur", "equityEur", "pricePerLivingM2"] as const) {
      expect(withWorks[key]).toBe(without[key]);
    }
    expect(costs(withWorks)).toBe(costs(without));
  });

  it("leaves the analysis as before without a value", () => {
    // Frozen from analyze() as it was before the budget existed.
    expect(without).toMatchObject({
      extraEur: 46280,
      cashToCloseEur: 446280,
      loanEur: 366280,
      monthlyDebt: 1665,
      monthlyTotal: 2056,
      remainingDebtEur: 284648,
      score: 75,
      worksEur: null,
    });
    expect(analyze(listing, model, { worksEur: null })).toEqual(without);
  });

  it("keeps the total unknown with an unknown state", () => {
    const stateless = { ...listing, state: null, postalCode: null };
    const analysis = analyze(stateless, { ...model, defaultState: null }, { worksEur: 50000 });
    expect(analysis.cashToCloseEur).toBeNull();
    expect(analysis.loanEur).toBeNull();
  });

  it("lowers affordability and the budget price", () => {
    expect(budget(withWorks)).toBeLessThan(budget(without));
    const before = maxOffer(listing, model)!.budgetPriceEur!;
    expect(maxOffer(listing, model, { worksEur: 50000 })!.budgetPriceEur!).toBeLessThan(before);
  });

  it("does not raise the home's value in the rent comparison", () => {
    const plain = purchaseOf(without, model.interestPercent)!;
    const worked = purchaseOf(withWorks, model.interestPercent)!;
    expect(worked.purchasePriceEur).toBe(plain.purchasePriceEur);
    expect(worked.closingCostsEur).toBe(plain.closingCostsEur + 50000);
    const rent = { offer: "rent" as const, city: "Frankfurt", propertyType: "apartment" as const, livingAreaM2: 80, priceEur: 1200, coldRentEur: 1200 };
    const subject = { offer: "buy" as const, city: "Frankfurt", propertyType: "apartment" as const, livingAreaM2: 80, priceEur: 400000, coldRentEur: null };
    const value = (purchase: typeof plain) => rentAgainstBuy({ ...subject, purchase }, [rent], model)!.horizon!.homeValueEur;
    expect(value(worked)).toBe(value(plain));
  });

  it("accepts a positive number or null, and no number for a rental", () => {
    expect(readRenovation({}, { offer: "buy" })).toEqual({ ok: true, changes: {} });
    expect(readRenovation({ renovationEur: 80000 }, { offer: "buy" })).toEqual({ ok: true, changes: { renovationEur: 80000 } });
    expect(readRenovation({ renovationEur: null }, { offer: "rent" })).toEqual({ ok: true, changes: { renovationEur: null } });
    for (const renovationEur of [0, -1, "80000", Number.NaN, true]) {
      expect(readRenovation({ renovationEur }, { offer: "buy" }).ok).toBe(false);
    }
    expect(readRenovation({ renovationEur: 1 }, { offer: "rent" }).ok).toBe(false);
  });
});
