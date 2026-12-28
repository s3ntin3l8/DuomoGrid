import { describe, expect, it } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { purchaseOf } from "../../src/domain/compare.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { annuityMonthly, remainingBalance, roundEuro } from "../../src/domain/reference.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";

const parsed = parseIngest({ title: "Flat", offer: "buy", priceEur: 400000, livingAreaM2: 80, city: "Frankfurt", state: "HE", propertyType: "apartment", hausgeldEur: 300, energyClass: "C" });
if (!parsed.ok) throw new Error(parsed.error);
const listing: ListingInput = parsed.listing;

const none: Assumptions = { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur: 2000 };
const second = (extra: Partial<Assumptions> = {}): Assumptions => ({ ...none, secondLoanEur: 100000, secondLoanTermYears: 30, ...extra });
const run = (assumptions: Assumptions) => analyze(listing, assumptions, { nowYear: 2026 });

describe("analyze with a second loan", () => {
  it("changes nothing without one, whether the amount is null or 0", () => {
    const plain = run(none);
    expect(plain.secondLoan).toBeNull();
    expect(plain.monthlyDebt).toBe(roundEuro(annuityMonthly(plain.loanEur!, 3.6, 30)));
    expect(run({ ...none, secondLoanEur: 0, secondLoanInterestPercent: 9, secondLoanTermYears: 5 })).toEqual(plain);
  });

  it("splits the loan and adds both payments and balances", () => {
    const plain = run(none);
    const split = run(second());
    const main = split.loanEur! - 100000;
    const mainMonthly = roundEuro(annuityMonthly(main, 3.6, 30));
    const secondMonthly = roundEuro(annuityMonthly(100000, 2, 30));
    expect(split.loanEur).toBe(plain.loanEur);
    expect(split.monthlyDebt).toBe(mainMonthly + secondMonthly);
    expect(split.monthlyDebt!).toBeLessThan(plain.monthlyDebt!);
    expect(split.monthlyTotal!).toBeLessThan(plain.monthlyTotal!);
    const mainOwed = remainingBalance(main, 3.6, 30, 10, mainMonthly);
    const secondOwed = roundEuro(remainingBalance(100000, 2, 30, 10, secondMonthly));
    expect(split.secondLoan).toEqual({ loanEur: 100000, monthlyEur: secondMonthly, interestPercent: 2, termYears: 30, remainingDebtEur: secondOwed });
    expect(split.remainingDebtEur).toBe(roundEuro(mainOwed) + secondOwed);
    expect(split.refinanceMonthlyPlus1Eur).toBe(roundEuro(annuityMonthly(mainOwed, 4.6, 20)) + secondMonthly);
    expect(split.refinanceMonthlyPlus2Eur).toBe(roundEuro(annuityMonthly(mainOwed, 5.6, 20)) + secondMonthly);
    expect(split.initialRepaymentPercent).toBeCloseTo(((mainMonthly * 12 - main * 0.036) / main) * 100, 10);
  });

  it("drops a second loan repaid within the fixed period from what is owed and refinanced", () => {
    const split = run(second({ secondLoanTermYears: 8 }));
    expect(split.secondLoan!.remainingDebtEur).toBe(0);
    const main = split.loanEur! - 100000;
    const owed = remainingBalance(main, 3.6, 30, 10, roundEuro(annuityMonthly(main, 3.6, 30)));
    expect(split.remainingDebtEur).toBe(roundEuro(owed));
    expect(split.refinanceMonthlyPlus1Eur).toBe(roundEuro(annuityMonthly(owed, 4.6, 20)));
  });

  it("cuts an amount above the loan to the loan", () => {
    const all = run(second({ secondLoanEur: 5_000_000, secondLoanTermYears: 20, specialRepaymentEurYear: 1000 }));
    expect(all.secondLoan!.loanEur).toBe(all.loanEur);
    expect(all.monthlyDebt).toBe(all.secondLoan!.monthlyEur);
    expect(all.initialRepaymentPercent).toBe(0);
    expect(all.specialRepaymentEurYear).toBe(0);
    expect(all.debtFreeAfterYears).toBe(20);
    expect(all.refinanceMonthlyPlus1Eur).toBe(all.secondLoan!.monthlyEur);
  });

  it("has none without a loan", () => {
    const paid = run(second({ equityMode: "eur", equityEur: 1_000_000 }));
    expect(paid.loanEur).toBe(0);
    expect(paid.monthlyDebt).toBe(0);
    expect(paid.secondLoan).toBeNull();
  });

  it("gives the score and the budget part the new payment", () => {
    const tight = { monthlyBudgetEur: run(second()).monthlyTotal! };
    const split = run(second(tight));
    const plain = run({ ...none, ...tight });
    const budget = (analysis: typeof plain) => analysis.subscores.find((part) => part.key === "budget")!.score;
    expect(budget(split)).toBeGreaterThan(budget(plain));
    expect(split.score!).toBeGreaterThan(plain.score!);
  });

  it("hands rent-versus-buy the whole loan at the rate weighted by amount", () => {
    const split = run(second());
    const loan = split.loanEur!;
    const purchase = purchaseOf(split, 3.6)!;
    expect(purchase.loanEur).toBe(loan);
    expect(purchase.interestPercent).toBeCloseTo((3.6 * (loan - 100000) + 2 * 100000) / loan, 10);
    expect(purchaseOf(run(none), 3.6)!.interestPercent).toBe(3.6);
  });
});
