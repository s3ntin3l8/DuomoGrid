/**
 * What a home is worth, from the owner's figures and published ones. It is an estimate for display:
 * it feeds no score, verdict, flag or maximum offer. A missing input stays missing.
 */
import { cohortSummary, type CohortRow } from "../compare.js";
import type { DistrictSaleBand } from "../district-band.js";
import type { Offer, PropertyType } from "../types.js";
import type { CensusRent } from "./census-rent.js";
import { comparisonValue, type ComparisonValue } from "./comparison.js";
import { costValue, landValue, pointsMatter, remainingLife, type CostInput, type CostResult } from "./cost.js";
import { incomeValue, type IncomeMissing, type IncomeValue } from "./income.js";
import { VALUATION_KEYS, type ValuationInputs } from "./inputs.js";
import type { RentIndexEstimate } from "./rent-index.js";

/** Fewer saved rentals than this give no median rent. */
const MIN_RENTALS = 3;

export type InputOrigin = "owner" | "listing" | "bodenrichtwert" | "rentIndex" | "savedRentals" | "census2022" | "assumptions" | "default";

export type ResolvedInput<T> = {
  value: T | null;
  /** Null exactly when the value is. */
  origin: InputOrigin | null;
  caveat?: string;
  /** How many saved rentals the median rent comes from. */
  count?: number;
};

export type ResolvedInputs = { [K in keyof ValuationInputs]: ResolvedInput<NonNullable<ValuationInputs[K]>> } & {
  plotAreaM2: ResolvedInput<number>;
  livingAreaM2: ResolvedInput<number>;
  /** Years since `yearBuilt`. A refurbishment does not change it; the owner enters modernisation points. */
  age: ResolvedInput<number>;
  constructionCostIndex: ResolvedInput<number>;
};

export type ValuationMethod = "cost" | "comparison" | "income";

export type IncomeEstimate = Exclude<IncomeValue, { value: null }> | { value: null; missing: (IncomeMissing | "plotAreaM2" | "ownershipShare")[] };

export type Valuation = {
  inputs: ResolvedInputs;
  /** The local comparative rent (Mietspiegel), also when the owner's own rent goes before it. */
  rentIndex: RentIndexEstimate | null;
  /** False when the building is so new that the points change nothing. True while its age is unknown. */
  modernisationPointsNeeded: boolean;
  /** Null for anything but a house, and for a leasehold. */
  cost: CostResult | null;
  income: IncomeEstimate | null;
  comparison: ComparisonValue | null;
  lead: ValuationMethod | null;
  /** The span of the available methods. An end is null when nothing is available or a sale band is open there. */
  low: number | null;
  high: number | null;
  askingVsLeadPercent: number | null;
  /** `standIn`: the method that leads for this kind of home has no value, so `lead` names another one. */
  reason: "leasehold" | "standIn" | null;
};

export type ValuationSubject = {
  id: string;
  offer: Offer;
  propertyType: PropertyType;
  city: string;
  priceEur: number | null;
  livingAreaM2: number | null;
  plotAreaM2: number | null;
  yearBuilt: number | null;
  condoFeeEur: number | null;
  leasehold: boolean;
  /** The listing's point is approximate. */
  approximate: boolean;
};

export type ValuationContext = {
  owner: ValuationInputs;
  /** The published Bodenrichtwert at the listing's point, when there is one. */
  published: { eurPerM2: number } | null;
  constructionCostIndex: number | null;
  /** What the owner's rent index gives for this home, when one applies. */
  rentIndex: RentIndexEstimate | null;
  /** The census rent of the listing's square kilometre. The last resort for the rent. */
  censusRent: CensusRent | null;
  saleBand: DistrictSaleBand | null;
  /** All saved listings. */
  rows: (CohortRow & { id: string })[];
  /** The stated price of the parking spaces, as `Analysis.parkingEur`. */
  parkingEur: number | null;
  now: Date;
};

const LEAD: Partial<Record<PropertyType, ValuationMethod>> = { house: "cost", apartment: "comparison", multi: "income" };
const METHODS: readonly ValuationMethod[] = ["cost", "comparison", "income"];

function known<T>(value: T | null, origin: InputOrigin): ResolvedInput<T> {
  return { value, origin: value == null ? null : origin };
}

function censusInput({ eurPerM2, basis }: CensusRent, approximate: boolean): ResolvedInput<number> {
  const caveat = [
    `Average net cold rent of existing contracts, census of 15 May 2022${basis === "class" ? ", homes of this age and size" : ""}.`,
    "New contracts usually cost more, so the income value tends to come out low.",
  ];
  if (approximate) caveat.push("The listing's location is approximate, so this may be the figure of a neighbouring square kilometre.");
  return { ...known(eurPerM2, "census2022"), caveat: caveat.join(" ") };
}

function rentIndexInput(estimate: RentIndexEstimate & { value: number }): ResolvedInput<number> {
  const { borrowed, city, validFrom, expired, rentLevel } = estimate;
  const caveat = [`Local comparative rent (Mietspiegel) of ${city}, valid from ${validFrom}. An orientation, not legal advice on a rent increase.`];
  if (expired) caveat.push(`It expired after ${estimate.validUntil}.`);
  if (borrowed) {
    caveat.push("Borrowed for a town without its own: rents there can differ.");
    if (!rentLevel) caveat.push("The rent levels of the two places were not compared.");
    else {
      const { differencePercent } = rentLevel;
      caveat.push(
        `Census rents of May 2022 here are ${Math.abs(differencePercent)} percent ${differencePercent < 0 ? "below" : "above"} those there${rentLevel.warning ? ", so the borrowed rent may be far off" : ""}.`,
      );
    }
  }
  return { ...known(estimate.value, "rentIndex"), caveat: caveat.join(" ") };
}

function resolveInputs(subject: ValuationSubject, context: ValuationContext): ResolvedInputs {
  const { owner, published } = context;
  const inputs = Object.fromEntries(VALUATION_KEYS.map((key) => [key, known<unknown>(owner[key], "owner")])) as unknown as ResolvedInputs;

  if (owner.landEurPerM2 == null && published) {
    inputs.landEurPerM2 = known(published.eurPerM2, "bodenrichtwert");
    if (subject.approximate) inputs.landEurPerM2.caveat = "The listing's location is approximate, so this may be the land value of a neighbouring zone.";
  }

  if (owner.rentEurPerM2 == null && context.rentIndex?.value != null) {
    inputs.rentEurPerM2 = rentIndexInput(context.rentIndex);
  } else if (owner.rentEurPerM2 == null) {
    const rentals = cohortSummary(
      { offer: "rent", city: subject.city, propertyType: subject.propertyType, livingAreaM2: subject.livingAreaM2, priceEur: null, coldRentEur: null },
      context.rows,
    );
    if (rentals.count >= MIN_RENTALS) inputs.rentEurPerM2 = { ...known(rentals.medianEurPerM2, "savedRentals"), count: rentals.count };
    else if (context.censusRent) inputs.rentEurPerM2 = censusInput(context.censusRent, subject.approximate);
  }

  // An apartment's plot belongs to all owners, and so may a house's when it pays a Hausgeld.
  const wholePlot = subject.propertyType !== "apartment" && !(subject.propertyType === "house" && subject.condoFeeEur != null);
  if (owner.ownershipShare == null && wholePlot) inputs.ownershipShare = known(1, "default");

  inputs.plotAreaM2 = known(subject.plotAreaM2, "listing");
  inputs.livingAreaM2 = known(subject.livingAreaM2, "listing");
  inputs.age = known(subject.yearBuilt == null ? null : context.now.getFullYear() - subject.yearBuilt, "listing");
  inputs.constructionCostIndex = known(context.constructionCostIndex, "assumptions");
  return inputs;
}

function costOf(inputs: ResolvedInputs): CostResult {
  const input: CostInput = {
    landEurPerM2: inputs.landEurPerM2.value,
    plotAreaM2: inputs.plotAreaM2.value,
    ownershipShare: inputs.ownershipShare.value,
    grossFloorAreaM2: inputs.grossFloorAreaM2.value,
    kind: inputs.kind.value,
    storeys: inputs.storeys.value,
    cellar: inputs.cellar.value,
    attic: inputs.attic.value,
    level: inputs.standardLevel.value,
    constructionCostIndex: inputs.constructionCostIndex.value,
    age: inputs.age.value,
    modernisationPoints: inputs.modernisationPoints.value,
    outdoorWorksEur: inputs.outdoorWorksEur.value,
    marketFactor: inputs.costMarketFactor.value,
  };
  const result = costValue(input);
  // `costValue` counts an absent share as the whole plot, which is wrong for a home that needs one.
  if (inputs.ownershipShare.value != null) return result;
  return { value: null, missing: [...(result.value === null ? result.missing : []), "ownershipShare"] };
}

function incomeOf(subject: ValuationSubject, inputs: ResolvedInputs): IncomeEstimate {
  const landEurPerM2 = inputs.landEurPerM2.value;
  const plotAreaM2 = inputs.plotAreaM2.value;
  const ownershipShare = inputs.ownershipShare.value;
  const age = inputs.age.value;
  const modernisationPoints = inputs.modernisationPoints.value;
  const result = incomeValue({
    propertyType: subject.propertyType,
    livingAreaM2: subject.livingAreaM2,
    rentEurPerM2: inputs.rentEurPerM2.value,
    parkingRentEur: inputs.parkingRentEur.value,
    landValueEur:
      landEurPerM2 != null && plotAreaM2 != null && ownershipShare != null ? landValue({ landEurPerM2, plotAreaM2, ownershipShare }) : null,
    landValueEurPerM2: landEurPerM2,
    yieldPercent: inputs.yieldPercent.value,
    remainingLifeYears: age != null ? remainingLife({ age, modernisationPoints }) : null,
    homes: inputs.homes.value,
  });
  if (result.value !== null || !result.missing.includes("landValueEur")) return result;
  // Name what the land value lacks, not only the land value.
  const missing = new Set<IncomeMissing | "plotAreaM2" | "ownershipShare">(result.missing);
  if (landEurPerM2 == null) missing.add("landValueEurPerM2");
  if (plotAreaM2 == null) missing.add("plotAreaM2");
  if (ownershipShare == null) missing.add("ownershipShare");
  return { value: null, missing: [...missing] };
}

type Range = { low: number | null; high: number | null };

/** A single figure is a range of no width. Null when the method has no value. */
function rangeOf(estimate: { value: number | null | Range } | null): Range | null {
  const value = estimate?.value;
  if (value == null) return null;
  return typeof value === "number" ? { low: value, high: value } : value;
}

/** 0 within the range, otherwise the distance from its nearer end. */
function askingAgainst(asking: number, { low, high }: Range): number {
  const end = low != null && asking < low ? low : high != null && asking > high ? high : null;
  return end == null ? 0 : Math.round((asking / end - 1) * 1000) / 10;
}

/** Null for a rental and for a plot, which have no estimate. */
export function valuationOf(subject: ValuationSubject, context: ValuationContext): Valuation | null {
  if (subject.offer !== "buy" || subject.propertyType === "land") return null;
  const inputs = resolveInputs(subject, context);
  const modernisationPointsNeeded = inputs.age.value == null || pointsMatter(inputs.age.value);
  const none = { inputs, modernisationPointsNeeded, rentIndex: context.rentIndex, cost: null, income: null, comparison: null, lead: null, low: null, high: null, askingVsLeadPercent: null };
  if (subject.leasehold) return { ...none, reason: "leasehold" };

  const estimates = {
    cost: subject.propertyType === "house" ? costOf(inputs) : null,
    income: incomeOf(subject, inputs),
    comparison: comparisonValue({
      subject: { id: subject.id, city: subject.city, propertyType: subject.propertyType, livingAreaM2: subject.livingAreaM2 },
      ownerEurPerM2: inputs.comparableEurPerM2.value,
      saleBand: context.saleBand,
      rows: context.rows,
      parkingEur: context.parkingEur,
    }),
  };
  const ranges = { cost: rangeOf(estimates.cost), income: rangeOf(estimates.income), comparison: rangeOf(estimates.comparison) };
  const usual = LEAD[subject.propertyType];
  const lead = usual && ranges[usual] ? usual : (METHODS.find((method) => ranges[method]) ?? null);
  const available = METHODS.flatMap((method) => ranges[method] ?? []);
  const span = (end: keyof Range, pick: (...values: number[]) => number) => {
    const values = available.map((range) => range[end]);
    return values.length && values.every((value) => value != null) ? pick(...(values as number[])) : null;
  };

  let askingVsLeadPercent: number | null = null;
  const range = lead ? ranges[lead] : null;
  if (range && subject.priceEur != null && subject.priceEur > 0) {
    // Compare like with like: parking is added to the asking price when the leading value holds it.
    const withParking = lead === "comparison" || (lead === "income" && (inputs.parkingRentEur.value ?? 0) > 0);
    askingVsLeadPercent = askingAgainst(subject.priceEur + (withParking ? (context.parkingEur ?? 0) : 0), range);
  }

  return {
    inputs,
    modernisationPointsNeeded,
    rentIndex: context.rentIndex,
    ...estimates,
    lead,
    low: span("low", Math.min),
    high: span("high", Math.max),
    askingVsLeadPercent,
    reason: lead && lead !== usual ? "standIn" : null,
  };
}
