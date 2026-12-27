import { analyze, type AnalysisContext } from "./analyze.js";
import { roundEuro } from "./reference.js";
import type { Assumptions, ListingInput } from "./types.js";

/** What a bought plot costs with a house built on it. Every building figure is the owner's own estimate. */
export type BuildProject = {
  /** Living area times the owner's price per m². */
  buildingEur: number;
  /** Survey, permits, connections and outdoor works, as the owner's share of the building cost. */
  ancillaryEur: number;
  /** Part of `purchaseCostsEur`. Charged on the plot only, as when plot and house are bought separately. */
  transferTaxEur: number;
  /** Transfer tax, notary, land register and commission of the plot. */
  purchaseCostsEur: number;
  /** Plot, any parking bought with it, purchase costs, building and ancillary costs. */
  totalEur: number;
  equityEur: number;
  loanEur: number;
  monthlyDebt: number;
};

/**
 * Plot plus house, beside the analysis of the plot, which it never changes. Null when any input is unknown, never 0.
 * Building and ancillary costs take the place of `worksEur`, so a renovation budget is not part of it.
 */
export function buildProject(
  listing: ListingInput,
  plannedLivingAreaM2: number | null,
  assumptions: Assumptions,
  market: AnalysisContext = {},
): BuildProject | null {
  if (listing.offer !== "buy" || listing.propertyType !== "land") return null;
  const { buildEurPerM2, buildExtraPercent } = assumptions;
  if (plannedLivingAreaM2 == null || buildEurPerM2 == null || buildExtraPercent == null) return null;
  const buildingEur = roundEuro(plannedLivingAreaM2 * buildEurPerM2);
  const ancillaryEur = roundEuro((buildingEur * buildExtraPercent) / 100);
  const analysis = analyze(listing, assumptions, { ...market, worksEur: buildingEur + ancillaryEur });
  const { transferTaxEur, extraEur, cashToCloseEur, equityEur, loanEur, monthlyDebt } = analysis;
  if (transferTaxEur == null || extraEur == null || cashToCloseEur == null || equityEur == null || loanEur == null || monthlyDebt == null) return null;
  return { buildingEur, ancillaryEur, transferTaxEur, purchaseCostsEur: extraEur, totalEur: cashToCloseEur, equityEur, loanEur, monthlyDebt };
}

/** The planned living area the owner enters for a plot. Only PATCH writes it. */
export function readPlannedArea(
  body: Record<string, unknown>,
  row: { propertyType: string },
): { ok: true; changes: { plannedLivingAreaM2?: number | null } } | { ok: false; error: string } {
  if (!Object.prototype.hasOwnProperty.call(body, "plannedLivingAreaM2")) return { ok: true, changes: {} };
  if (row.propertyType !== "land") return { ok: false, error: "Only a building plot has a planned living area." };
  const value = body.plannedLivingAreaM2;
  if (value === null) return { ok: true, changes: { plannedLivingAreaM2: null } };
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return { ok: false, error: "The planned living area must be a positive number of square metres, or null." };
  }
  return { ok: true, changes: { plannedLivingAreaM2: value } };
}
