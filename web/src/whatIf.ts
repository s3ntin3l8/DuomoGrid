import { analyze, type Analysis } from "../../src/domain/analyze";
import type { ListingInput, Assumptions as DomainAssumptions } from "../../src/domain/types";
import type { Assumptions, DeskListing } from "./api";

/** A trial figure. Nothing here is saved. */
export type MonthlyAt = {
  eur: number;
  /** False when a running cost is unknown, so the figure is only what is known so far. */
  complete: boolean;
  /**
   * For a multi-family house with a known rent, what the owner adds each month at that price. The budget is checked
   * against this, not `eur`. It needs `analysisInputs`, so it is left out without them.
   */
  ownShareEur?: number;
};

/**
 * The monthly cost of a purchase with the price replaced. Only the loan depends on the price, so the running
 * costs stay the server's own, including those it read from the description.
 */
export function monthlyAtPrice(row: DeskListing, priceEur: number, assumptions: Assumptions): MonthlyAt | null {
  if (row.listing.offer !== "buy") return null;
  const { monthlyTotal, monthlyPartial, monthlyDebt, monthlyHeating, monthlyCondoFee, heatingCountedInCondoFee, parkingUnitEur, parkingSpaces } = row.analysis;
  // A parking space found only in the description is part of the loan too, and only the analysis holds it.
  const parking = parkingUnitEur != null ? { parkingPriceEur: parkingUnitEur, parkingSpaces } : {};
  const listing = { ...row.listing, ...parking, priceEur } as unknown as ListingInput;
  const debt = analyze(listing, assumptions as unknown as DomainAssumptions, { worksEur: row.analysis.worksEur }).monthlyDebt;
  if (debt == null) return null;
  const running = Math.max(0, (monthlyTotal ?? monthlyPartial ?? 0) - (monthlyDebt ?? 0));
  const inputs = row.analysisInputs;
  const ownShare = inputs
    ? analyze({ ...inputs.listing, priceEur }, assumptions as unknown as DomainAssumptions, inputs.market).monthlyOwnShareEur
    : null;
  // Without an asking price the server has no total, so ask the running costs themselves. The others that a total needs
  // (upkeep, insurance) are only unknown without a living area, and then heating is unknown too.
  return {
    eur: debt + running,
    complete: (heatingCountedInCondoFee || monthlyHeating != null) && monthlyCondoFee != null,
    ...(ownShare == null ? {} : { ownShareEur: ownShare }),
  };
}

/** What the calculator changes. A figure that is left out stays as saved. */
export type Trial = {
  equityEur?: number;
  interestPercent?: number;
  /** Repayment in the first year, as a yearly percentage of the loan. */
  repaymentPercent?: number;
  specialRepaymentEurYear?: number;
  /** Everything at the main loan's terms. */
  secondLoanOff?: boolean;
};

/**
 * The term of an annuity paid monthly whose first year repays this share of the loan: the monthly payment is
 * loan × (interest + repayment) / 12. `Infinity` without any repayment.
 */
export function repaymentToTermYears(interestPercent: number, repaymentPercent: number): number {
  if (!(repaymentPercent > 0)) return Infinity;
  if (interestPercent === 0) return 100 / repaymentPercent;
  return Math.log((interestPercent + repaymentPercent) / repaymentPercent) / Math.log(1 + interestPercent / 1200) / 12;
}

/** The inverse of `repaymentToTermYears`: the first year's repayment of a loan over this term. */
export function termYearsToRepayment(interestPercent: number, termYears: number): number {
  if (interestPercent === 0) return 100 / termYears;
  return interestPercent / ((1 + interestPercent / 1200) ** (termYears * 12) - 1);
}

/**
 * A trial's term as it would be saved: whole months, written in years with two decimals, which `analyze()` reads back
 * as the same number of months. The calculator, "Make these my assumptions" and the assumptions' repayment field use it,
 * so they show one figure.
 */
export function savedTermYears(interestPercent: number, repaymentPercent: number): number {
  const months = Math.max(1, Math.round(repaymentToTermYears(interestPercent, repaymentPercent) * 12));
  return Math.round((months / 12) * 100) / 100;
}

/** The saved assumptions with the trial's figures in place. */
export function trialAssumptions(assumptions: Assumptions, trial: Trial): Assumptions {
  const next = { ...assumptions };
  if (trial.equityEur != null) {
    next.equityMode = "eur";
    next.equityEur = trial.equityEur;
  }
  if (trial.secondLoanOff) next.secondLoanEur = null;
  if (trial.interestPercent != null && trial.interestPercent !== assumptions.interestPercent) {
    next.interestPercent = trial.interestPercent;
    next.interestProvenance = { source: "user", asOf: null, note: null };
  }
  if (trial.specialRepaymentEurYear != null) next.specialRepaymentEurYear = trial.specialRepaymentEurYear;
  // Another rate keeps the repayment, so the term moves with it.
  if (trial.repaymentPercent != null || next.interestPercent !== assumptions.interestPercent) {
    const repayment = trial.repaymentPercent ?? termYearsToRepayment(assumptions.interestPercent, assumptions.termYears);
    next.termYears = savedTermYears(next.interestPercent, repayment);
    // A fixed-rate period longer than the loan is the whole loan.
    next.fixedYears = Math.min(assumptions.fixedYears, next.termYears);
  }
  return next;
}

/** The server's analysis of this listing with the trial's figures. Null until the detail response is there. */
export function tryNumbers(row: DeskListing, assumptions: Assumptions, trial: Trial): Analysis | null {
  const inputs = row.analysisInputs;
  if (!inputs) return null;
  return analyze(inputs.listing, trialAssumptions(assumptions, trial) as unknown as DomainAssumptions, inputs.market);
}
