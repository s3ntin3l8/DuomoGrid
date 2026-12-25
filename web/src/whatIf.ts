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
  const { monthlyTotal, monthlyPartial, monthlyDebt, monthlyHeating, monthlyCondoFee, parkingUnitEur, parkingSpaces } = row.analysis;
  // A parking space found only in the description is part of the loan too, and only the analysis holds it.
  const parking = parkingUnitEur != null ? { parkingPriceEur: parkingUnitEur, parkingSpaces } : {};
  const listing = { ...row.listing, ...parking, priceEur } as unknown as ListingInput;
  const debt = analyze(listing, assumptions as unknown as DomainAssumptions).monthlyDebt;
  if (debt == null) return null;
  const running = Math.max(0, (monthlyTotal ?? monthlyPartial ?? 0) - (monthlyDebt ?? 0));
  // Without an asking price the server has no total, so ask the running costs themselves. The others that a total needs
  // (upkeep, insurance) are only unknown without a living area, and then heating is unknown too.
  return { eur: debt + running, complete: monthlyHeating != null && monthlyCondoFee != null };
}
