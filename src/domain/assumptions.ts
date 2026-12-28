import {
  BUILTIN_PROVENANCE,
  DEFAULT_ASSUMPTIONS,
  DEFAULT_ENERGY_RATES,
  ENERGY_RATES,
  STATES,
  TARGET_TYPES,
  type Assumptions,
  type EnergyRateAssumptions,
  type Provenance,
  type StateId,
  type TargetType,
} from "./types.js";

function numberOr(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** A cost cannot be negative, so a negative figure falls back to the default rather than lowering the monthly total. */
function nonNegative(value: unknown, fallback: number): number {
  const parsed = numberOr(value, fallback);
  return parsed >= 0 ? parsed : fallback;
}

/** A period of zero or less is meaningless, so it falls back to the default. */
function positive(value: unknown, fallback: number): number {
  const parsed = numberOr(value, fallback);
  return parsed > 0 ? parsed : fallback;
}

/** A yearly change may be negative, but never -100 percent or less, where compounding stops making sense. */
function yearlyRate(value: unknown, fallback: number): number {
  const parsed = numberOr(value, fallback);
  return parsed > -100 && parsed <= 1000 ? parsed : fallback;
}

function numberOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The building figures have no default to fall back to, so an impossible one reads as none. */
function positiveOrNull(value: unknown): number | null {
  const parsed = numberOrNull(value);
  return parsed != null && parsed > 0 ? parsed : null;
}

function nonNegativeOrNull(value: unknown): number | null {
  const parsed = numberOrNull(value);
  return parsed != null && parsed >= 0 ? parsed : null;
}

/** A short name of the owner's own. Nothing but blanks is none. */
function labelOrNull(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  return [...value.trim()].slice(0, max).join("").trim() || null;
}

/** A row saved before the per-type targets existed reads as none of them set. */
function targetsByType(value: unknown): Record<TargetType, number | null> {
  const body = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(TARGET_TYPES.map((type) => [type, positiveOrNull(body[type])])) as Record<TargetType, number | null>;
}

/** A price index is about 100 to 300, so anything outside 50 to 500 is a typing mistake and reads as none. */
function priceIndexOrNull(value: unknown): number | null {
  const parsed = numberOrNull(value);
  return parsed != null && parsed >= 50 && parsed <= 500 ? parsed : null;
}

/**
 * Read the origin of a value. An unknown origin is `builtin`, never `user`: a row that claims the
 * user set a number but does not say so must not be protected from a refresh.
 */
function provenanceOr(value: unknown): Provenance {
  if (!value || typeof value !== "object") return BUILTIN_PROVENANCE;
  const body = value as Record<string, unknown>;
  const source = body.source === "user" || body.source === "market" || body.source === "builtin" ? body.source : "builtin";
  const asOf = typeof body.asOf === "string" && body.asOf.trim() ? body.asOf.trim() : null;
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim() : null;
  return { source, asOf, note };
}

/**
 * Read the heating rates.
 *
 * A rate is a price per kWh, so it is never negative and never zero: a zero would say the heat is
 * free. A row saved before the rates existed, or one that carries an unknown fuel, falls back to
 * the shipped rate with the `builtin` origin.
 */
function energyRatesOr(value: unknown): EnergyRateAssumptions {
  const body = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const rates = { ...DEFAULT_ENERGY_RATES };
  for (const rate of ENERGY_RATES) {
    const fallback = DEFAULT_ENERGY_RATES[rate];
    const raw = body[rate];
    const parsed = nonNegative(raw, fallback);
    rates[rate] = parsed > 0 ? parsed : fallback;
    rates[`${rate}Provenance` as keyof EnergyRateAssumptions] = provenanceOr(body[`${rate}Provenance`]) as never;
  }
  return rates;
}

/**
 * The assumptions as a language model or an MCP client gets them. The household's income and savings stay out, and an
 * analysis run on these carries no figure or flag they could be worked out from.
 */
export function withoutHouseholdMoney(assumptions: Assumptions): Assumptions {
  return { ...assumptions, netIncomeEurMonth: null, savingsEur: null };
}

export function normalizeAssumptions(input: unknown): Assumptions {
  const body = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const state = typeof body.defaultState === "string" ? body.defaultState.toUpperCase() : "";
  const defaultState = STATES.some((item) => item.id === state) ? (state as StateId) : null;
  const constructionCostIndex = priceIndexOrNull(body.constructionCostIndex);
  const termYears = positive(body.termYears, DEFAULT_ASSUMPTIONS.termYears);
  return {
    equityMode: body.equityMode === "eur" ? "eur" : "percent",
    equityPercent: numberOr(body.equityPercent, DEFAULT_ASSUMPTIONS.equityPercent),
    equityEur: numberOr(body.equityEur, DEFAULT_ASSUMPTIONS.equityEur),
    interestPercent: nonNegative(body.interestPercent, DEFAULT_ASSUMPTIONS.interestPercent),
    interestProvenance: provenanceOr(body.interestProvenance),
    termYears,
    // A fixed-rate period longer than the loan is the whole loan.
    fixedYears: Math.min(positive(body.fixedYears, DEFAULT_ASSUMPTIONS.fixedYears), termYears),
    specialRepaymentEurYear: nonNegative(body.specialRepaymentEurYear, DEFAULT_ASSUMPTIONS.specialRepaymentEurYear),
    secondLoanEur: nonNegativeOrNull(body.secondLoanEur),
    secondLoanInterestPercent: nonNegative(body.secondLoanInterestPercent, DEFAULT_ASSUMPTIONS.secondLoanInterestPercent),
    secondLoanTermYears: positive(body.secondLoanTermYears, DEFAULT_ASSUMPTIONS.secondLoanTermYears),
    secondLoanLabel: labelOrNull(body.secondLoanLabel, 40),
    notaryPercent: numberOr(body.notaryPercent, DEFAULT_ASSUMPTIONS.notaryPercent),
    notaryProvenance: provenanceOr(body.notaryProvenance),
    registerPercent: numberOr(body.registerPercent, DEFAULT_ASSUMPTIONS.registerPercent),
    registerProvenance: provenanceOr(body.registerProvenance),
    fallbackCommissionPercent: numberOr(body.fallbackCommissionPercent, DEFAULT_ASSUMPTIONS.fallbackCommissionPercent),
    commissionProvenance: provenanceOr(body.commissionProvenance),
    energyRates: energyRatesOr(body.energyRates),
    maintenanceEurPerM2Year: nonNegative(body.maintenanceEurPerM2Year, DEFAULT_ASSUMPTIONS.maintenanceEurPerM2Year),
    propertyTaxEurYear: nonNegative(body.propertyTaxEurYear, DEFAULT_ASSUMPTIONS.propertyTaxEurYear),
    apartmentPropertyTaxEurYear: nonNegative(body.apartmentPropertyTaxEurYear, DEFAULT_ASSUMPTIONS.apartmentPropertyTaxEurYear),
    insuranceEurPerM2Year: nonNegative(body.insuranceEurPerM2Year, DEFAULT_ASSUMPTIONS.insuranceEurPerM2Year),
    // At most 50 years: a longer comparison is not a plan, and the simulation is month by month.
    horizonYears: Math.min(positive(body.horizonYears, DEFAULT_ASSUMPTIONS.horizonYears), 50),
    equityReturnPercent: yearlyRate(body.equityReturnPercent, DEFAULT_ASSUMPTIONS.equityReturnPercent),
    appreciationPercent: yearlyRate(body.appreciationPercent, DEFAULT_ASSUMPTIONS.appreciationPercent),
    rentGrowthPercent: yearlyRate(body.rentGrowthPercent, DEFAULT_ASSUMPTIONS.rentGrowthPercent),
    monthlyBudgetEur: numberOrNull(body.monthlyBudgetEur),
    netIncomeEurMonth: positiveOrNull(body.netIncomeEurMonth),
    savingsEur: positiveOrNull(body.savingsEur),
    targetEurPerM2: numberOrNull(body.targetEurPerM2),
    targetEurPerM2ByType: targetsByType(body.targetEurPerM2ByType),
    defaultState,
    constructionCostIndex,
    // No index has no origin.
    constructionCostIndexProvenance:
      constructionCostIndex == null ? BUILTIN_PROVENANCE : provenanceOr(body.constructionCostIndexProvenance),
    buildEurPerM2: positiveOrNull(body.buildEurPerM2),
    buildExtraPercent: nonNegativeOrNull(body.buildExtraPercent),
  };
}
