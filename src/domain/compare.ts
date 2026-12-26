import { fold } from "./reference.js";
import type { analyze } from "./analyze.js";
import { rentVsBuy } from "./rent-vs-buy.js";
import type { Assumptions, Offer } from "./types.js";

export type CohortRow = {
  offer: Offer;
  city: string;
  propertyType: string;
  livingAreaM2: number | null;
  priceEur: number | null;
  coldRentEur: number | null;
};

/**
 * The rows a listing is compared with. A linked listing is the same home as its main one, so it is in no other
 * listing's sample, and its main listing is not in its own.
 */
export function cohortRows<T extends { id: string; duplicateOf: string | null }>(
  subject: { id: string; duplicateOf: string | null },
  rows: readonly T[],
): T[] {
  return rows.filter((row) => row.id === subject.id || (row.duplicateOf == null && row.id !== subject.duplicateOf));
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function perM2(row: CohortRow): number | null {
  if (row.livingAreaM2 == null || row.livingAreaM2 <= 0) return null;
  const money = row.offer === "rent" ? (row.coldRentEur ?? row.priceEur) : row.priceEur;
  if (money == null || money <= 0) return null;
  return money / row.livingAreaM2;
}

/** Within 0.7 to 1.3 times the living area. An unknown area on either side does not rule a row out. */
function similarArea(subject: CohortRow, other: CohortRow): boolean {
  if (subject.livingAreaM2 != null && other.livingAreaM2 != null && subject.livingAreaM2 > 0) {
    const ratio = other.livingAreaM2 / subject.livingAreaM2;
    if (ratio < 0.7 || ratio > 1.3) return false;
  }
  return true;
}

function similar(subject: CohortRow, other: CohortRow): boolean {
  if (other.offer !== subject.offer) return false;
  if (fold(other.city) !== fold(subject.city) || !fold(subject.city)) return false;
  if (other.propertyType !== subject.propertyType) return false;
  return similarArea(subject, other);
}

export function cohortSummary(subject: CohortRow, rows: CohortRow[]) {
  const values = rows.filter((row) => similar(subject, row)).map(perM2).filter((value): value is number => value != null);
  const medianEurPerM2 = median(values);
  const own = perM2(subject);
  const deltaPct = own != null && medianEurPerM2 != null && medianEurPerM2 > 0 ? ((own - medianEurPerM2) / medianEurPerM2) * 100 : null;
  return { count: values.length, medianEurPerM2, deltaPct };
}

/** What the buyer pays and owes on day one, read from the analysis. Null when any of it is unknown. */
export type PurchaseSnapshot = {
  purchasePriceEur: number;
  closingCostsEur: number;
  equityPaidEur: number;
  loanEur: number;
  runningMonthlyEur: number;
};

/** The day-one figures the rent comparison needs. All of them or none: an unknown cost is not 0. */
export function purchaseOf(analysis: ReturnType<typeof analyze>): PurchaseSnapshot | null {
  const { cashToCloseEur, extraEur, loanEur, monthlyRunning } = analysis;
  // Renovation money does not come back, so like the fees it is not part of the home's value.
  const worksEur = analysis.worksEur ?? 0;
  if (cashToCloseEur == null || extraEur == null || loanEur == null || monthlyRunning == null) return null;
  return {
    purchasePriceEur: cashToCloseEur - extraEur - worksEur,
    closingCostsEur: extraEur + worksEur,
    equityPaidEur: cashToCloseEur - loanEur,
    loanEur,
    runningMonthlyEur: monthlyRunning,
  };
}

export function rentAgainstBuy(subject: CohortRow & { purchase: PurchaseSnapshot | null }, rows: CohortRow[], assumptions: Assumptions) {
  if (subject.offer !== "buy") return null;
  const rents = rows.filter((row) => row.offer === "rent" && fold(row.city) === fold(subject.city) && row.propertyType === subject.propertyType && similarArea(subject, row));
  const cold = rents.map((row) => row.coldRentEur).filter((value): value is number => value != null && value > 0);
  const medianColdRentEur = median(cold);
  const horizon =
    subject.purchase != null && medianColdRentEur != null
      ? rentVsBuy({
          ...subject.purchase,
          interestPercent: assumptions.interestPercent,
          termYears: assumptions.termYears,
          coldRentEur: medianColdRentEur,
          horizonYears: assumptions.horizonYears,
          equityReturnPercent: assumptions.equityReturnPercent,
          appreciationPercent: assumptions.appreciationPercent,
          rentGrowthPercent: assumptions.rentGrowthPercent,
        })
      : null;
  return { rentCount: cold.length, medianColdRentEur, horizon };
}
