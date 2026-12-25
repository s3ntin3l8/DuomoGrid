import { analyze } from "../../src/domain/analyze";
import type { ListingInput, Assumptions as DomainAssumptions } from "../../src/domain/types";
import type { Assumptions, DeskListing } from "./api";

/** A trial figure. Nothing here is saved. */
export type MonthlyAt = {
  eur: number;
  /** False when a running cost is unknown, so the figure is only what is known so far. */
  complete: boolean;
};

/**
 * The monthly cost of a purchase with the price replaced. Only the loan depends on the price, so the running
 * costs stay the server's own, including those it read from the description.
 */
export function monthlyAtPrice(row: DeskListing, priceEur: number, assumptions: Assumptions): MonthlyAt | null {
  if (row.listing.offer !== "buy") return null;
  const listing = { ...row.listing, priceEur } as unknown as ListingInput;
  const debt = analyze(listing, assumptions as unknown as DomainAssumptions).monthlyDebt;
  if (debt == null) return null;
  const { monthlyTotal, monthlyPartial, monthlyDebt } = row.analysis;
  const running = Math.max(0, (monthlyTotal ?? monthlyPartial ?? 0) - (monthlyDebt ?? 0));
  // Without an asking price the server has no total, whatever else is known.
  return { eur: debt + running, complete: monthlyTotal != null };
}
