import type { Analysis } from "../../../src/domain/analyze";
import type { ListingInput } from "../../../src/domain/types";
import type { DeskListing } from "../api";
import { eur } from "../format";
import { t } from "../i18n";
import { stated } from "./parts";

/** The monthly lines besides the loan, shared by the Costs tab and the printed summary so they cannot differ. */
export type Running = {
  label: string;
  note: string | null;
  value: number | null;
  /** Paid as part of another line, so it has no amount of its own and is not an unknown one. */
  included?: boolean;
};

/** The heating line. Inside the condo fee it is not summed, and the estimate stays as its note. */
export function heatingLine(analysis: DeskListing["analysis"] | Analysis): Running {
  const label = t("calc.heating");
  const estimate = analysis.monthlyHeating;
  if (!analysis.heatingCountedInCondoFee) return { label, note: estimate == null ? null : t("calc.estimated"), value: estimate };
  return { label, note: estimate == null ? null : t("calc.heatingEstimated", { amount: eur(estimate) }), value: null, included: true };
}

/** A home's lines. A null value is an unknown amount. */
export function homeRunning(row: DeskListing, facts: ListingInput, analysis: DeskListing["analysis"] | Analysis) {
  const house = row.listing.propertyType === "house";
  const ownUpkeep = house && facts.condoFeeEur == null;
  const propertyTax = house || row.listing.propertyType === "apartment";
  // The server counts an unstated ground rent as 0 in its total, so the total is then only what is known.
  const groundUnknown = facts.leasehold && facts.groundRentEur == null;
  const lines: Running[] = [
    // A house without a Hausgeld has no condo fee, which is not an unknown one.
    ...(ownUpkeep ? [] : [{ label: t("detail.condoFee"), note: analysis.monthlyCondoFee == null ? null : t("calc.stated"), value: analysis.monthlyCondoFee }]),
    heatingLine(analysis),
    ...(facts.leasehold
      ? [{ label: t("detail.groundRent"), note: groundUnknown ? null : t("calc.stated"), value: groundUnknown ? null : analysis.monthlyGroundRent }]
      : []),
    ...(ownUpkeep ? [{ label: t("detail.maintenance"), note: t("calc.estimated"), value: analysis.monthlyMaintenance }] : []),
    ...(propertyTax ? [{ label: t("detail.propertyTax"), note: t("calc.estimated"), value: analysis.monthlyPropertyTax }] : []),
    ...(ownUpkeep ? [{ label: t("detail.insurance"), note: t("calc.estimated"), value: analysis.monthlyInsurance }] : []),
  ];
  return { lines, groundUnknown };
}

/** A multi-family house's lines. Without a Hausgeld the analysis counts 0, which is no line of its own. */
export function multiRunning(row: DeskListing): Running[] {
  const { analysis } = row;
  const { condoFeeEur, leasehold, groundRentEur } = stated(row);
  return [
    ...(condoFeeEur == null ? [] : [{ label: t("detail.condoFee"), note: null, value: analysis.monthlyCondoFee }]),
    ...(leasehold ? [{ label: t("detail.groundRent"), note: null, value: groundRentEur == null ? null : analysis.monthlyGroundRent }] : []),
    { label: t("detail.maintenance"), note: t("calc.estimated"), value: analysis.monthlyMaintenance },
    { label: t("detail.propertyTax"), note: t("calc.estimated"), value: analysis.monthlyPropertyTax },
    { label: t("detail.insurance"), note: t("calc.estimated"), value: analysis.monthlyInsurance },
  ];
}
