import { fold, roundEuro } from "./reference.js";
import { analyze } from "./analyze.js";
import { rentVsBuy } from "./rent-vs-buy.js";
import type { Assumptions, ListingInput, Offer } from "./types.js";

export type CohortRow = {
  offer: Offer;
  city: string;
  propertyType: string;
  livingAreaM2: number | null;
  priceEur: number | null;
  coldRentEur: number | null;
  /** The Hausgeld, read only from the saved purchases a rental is compared with. */
  condoFeeEur?: number | null;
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
  interestPercent: number;
  runningMonthlyEur: number;
};

/** The day-one figures the rent comparison needs. All of them or none: an unknown cost is not 0. */
export function purchaseOf(analysis: ReturnType<typeof analyze>, mainInterestPercent: number): PurchaseSnapshot | null {
  const { cashToCloseEur, extraEur, loanEur, monthlyRunning, secondLoan } = analysis;
  // Renovation money does not come back, so like the fees it is not part of the home's value.
  const worksEur = analysis.worksEur ?? 0;
  if (cashToCloseEur == null || extraEur == null || loanEur == null || monthlyRunning == null) return null;
  // An approximation: the comparison knows one loan and one rate. It gets the whole amount at the two rates weighted
  // by amount, over the main loan's term, so a second loan's own term is left out and the payment differs a little.
  const interestPercent =
    secondLoan && loanEur > 0
      ? (mainInterestPercent * (loanEur - secondLoan.loanEur) + secondLoan.interestPercent * secondLoan.loanEur) / loanEur
      : mainInterestPercent;
  return {
    purchasePriceEur: cashToCloseEur - extraEur - worksEur,
    closingCostsEur: extraEur + worksEur,
    equityPaidEur: cashToCloseEur - loanEur,
    loanEur,
    interestPercent,
    runningMonthlyEur: monthlyRunning,
  };
}

/** The home a rental is compared with, priced from saved purchases. */
export type SimilarHome = {
  saleCount: number;
  medianEurPerM2: number;
  priceEur: number;
  /** The loan and the running costs, without heating, so it stands beside a cold rent. */
  monthlyEur: number;
  coldRentEur: number;
  cashTiedUpEur: number;
};

type Subject = CohortRow & {
  purchase: PurchaseSnapshot | null;
  /** The listing as analysed. A rental needs it: the similar home is analysed from it. */
  home?: { listing: ListingInput; nowYear: number };
};

function horizonOf(purchase: PurchaseSnapshot, coldRentEur: number, assumptions: Assumptions) {
  return rentVsBuy({
    ...purchase,
    termYears: assumptions.termYears,
    coldRentEur,
    horizonYears: assumptions.horizonYears,
    equityReturnPercent: assumptions.equityReturnPercent,
    appreciationPercent: assumptions.appreciationPercent,
    rentGrowthPercent: assumptions.rentGrowthPercent,
  });
}

/**
 * Buying a home like this rental against renting it. The price is the median price per m² of the saved purchases of a
 * similar size in the same town and of the same type, times this living area. Null when any part is unknown.
 */
function buyAgainstRent(subject: Subject, rows: CohortRow[], assumptions: Assumptions) {
  const home = subject.home;
  const living = subject.livingAreaM2;
  const coldRentEur = subject.coldRentEur ?? subject.priceEur;
  if (!home || living == null || living <= 0 || coldRentEur == null || coldRentEur <= 0) return null;
  const sales = rows.filter((row) => similar({ ...subject, offer: "buy" }, row) && perM2(row) != null);
  const medianEurPerM2 = median(sales.map((row) => perM2(row)!));
  if (medianEurPerM2 == null) return null;
  const priceEur = roundEuro(medianEurPerM2 * living);
  // A house without a stated Hausgeld gets upkeep, tax and insurance from `analyze()`. A flat needs one, and only
  // the sample can say what it is: a rental's service charges are not a Hausgeld.
  const feePerM2 =
    subject.propertyType === "house" || subject.propertyType === "multi"
      ? null
      : median(sales.flatMap((row) => (row.condoFeeEur != null && row.livingAreaM2 ? [row.condoFeeEur / row.livingAreaM2] : [])));
  const analysis = analyze(
    {
      ...home.listing,
      offer: "buy",
      priceEur,
      coldRentEur: null,
      warmRentEur: null,
      condoFeeEur: feePerM2 == null ? null : roundEuro(feePerM2 * living),
      commissionPercent: null,
      commissionText: null,
      parkingSpaces: null,
      parkingPriceEur: null,
      leasehold: false,
      groundRentEur: null,
    },
    assumptions,
    { nowYear: home.nowYear },
  );
  const purchase = purchaseOf(analysis, assumptions.interestPercent);
  if (purchase == null || analysis.monthlyDebt == null) return null;
  const horizon = horizonOf(purchase, coldRentEur, assumptions);
  if (!horizon) return null;
  const similarHome: SimilarHome = {
    saleCount: sales.length,
    medianEurPerM2,
    priceEur,
    monthlyEur: analysis.monthlyDebt + purchase.runningMonthlyEur,
    coldRentEur,
    cashTiedUpEur: purchase.equityPaidEur,
  };
  // No rent sample: the rent is this listing's own.
  return { rentCount: 0, medianColdRentEur: null, horizon, similarHome };
}

/**
 * A purchase against renting something like it (the saved rentals), or a rental against buying something like it
 * (the saved purchases).
 */
export function rentAgainstBuy(subject: Subject, rows: CohortRow[], assumptions: Assumptions) {
  if (subject.offer === "rent") return buyAgainstRent(subject, rows, assumptions);
  const rents = rows.filter((row) => row.offer === "rent" && fold(row.city) === fold(subject.city) && row.propertyType === subject.propertyType && similarArea(subject, row));
  const cold = rents.map((row) => row.coldRentEur).filter((value): value is number => value != null && value > 0);
  const medianColdRentEur = median(cold);
  const horizon = subject.purchase != null && medianColdRentEur != null ? horizonOf(subject.purchase, medianColdRentEur, assumptions) : null;
  return { rentCount: cold.length, medianColdRentEur, horizon, similarHome: null };
}
