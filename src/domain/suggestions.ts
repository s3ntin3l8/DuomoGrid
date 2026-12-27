import { fetchConstructionIndex, type ConstructionIndex } from "./construction-index.js";
import { fetchEnergyPrices, type EnergyPrices } from "./energy-prices.js";
import type { GenesisCredentials, GenesisFailure } from "./genesis.js";
import { fetchHeatingOilPrice, KWH_PER_LITRE, type HeatingOilPrice } from "./heating-oil.js";
import { fetchMarketRates, suggestInterestRate, type MarketRates, type RateSuggestion } from "./market-rates.js";
import { ENERGY_RATES, type Assumptions, type EnergyRate, type EnergyRateProvenanceKey, type Provenance } from "./types.js";

/**
 * What the desk can offer for a value, and why. A suggestion is never applied on its own: the
 * owner accepts it, and then it becomes a `market` value that a later refresh may move.
 */
export type Suggestion = {
  value: number;
  /** The period the figure belongs to, as published. */
  asOf: string;
  /** Who published it. */
  source: string;
  /** The lower and upper bound of the range the figure sits in, when there is one. */
  lowPercent: number | null;
  highPercent: number | null;
  /** True when the publisher marked the figure provisional. It will be revised. */
  preliminary: boolean;
  /** A sentence the desk shows under the field. */
  detail: string;
};

export type MarketSnapshot = {
  /** The rates, or null when they could not be read. */
  rates: MarketRates | null;
  /** The energy prices, or null when there is no account or the feed failed. */
  energy: EnergyPrices | null;
  /** The heating oil price, or null when the bulletin could not be read. */
  oil: HeatingOilPrice | null;
  /** The construction price index, or null when there is no account or the feed failed. */
  construction: ConstructionIndex | null;
  /** When the snapshot was taken, as an ISO timestamp. */
  fetchedAt: string;
  /** Why a part of the snapshot is missing, when it is. */
  note: string | null;
};

/**
 * The values a refresh may move: the four financing and buying costs, the construction price
 * index, and the heating rates.
 */
export type MarketField = "interest" | "notary" | "register" | "commission" | "constructionCostIndex" | EnergyRate;

export type Suggestions = {
  interest: Suggestion | null;
  notary: Suggestion | null;
  register: Suggestion | null;
  commission: Suggestion | null;
  constructionCostIndex: Suggestion | null;
  /** The heating rates for electricity, gas and oil. The other fuels have no published price. */
  energy: Partial<Record<EnergyRate, Suggestion>>;
};

/**
 * The notary and land register fees are set by the Gerichts- und Notarkostengesetz, the same in
 * every federal state, and the buyer's share of the commission is capped by law. They are not
 * market figures and there is nothing to refresh, so they carry a rule as their source.
 *
 * There is no publication date for a rule, so `asOf` stays empty: a year written here would read
 * as "this figure is as of that year", which a statute cannot be.
 */
const NOTARY_SUGGESTION = {
  value: 1.5,
  asOf: "",
  source: "Gerichts- und Notarkostengesetz (GNotKG)",
  detail: "Notary and land register together are about 1.5 percent of the price. The fees are the same in every state.",
};

const REGISTER_SUGGESTION = {
  value: 0.5,
  asOf: "",
  source: "Gerichts- und Notarkostengesetz (GNotKG)",
  detail: "The land register costs about 0.5 percent of the price.",
};

const COMMISSION_SUGGESTION = {
  value: 3.57,
  asOf: "",
  source: "§ 656c BGB",
  detail: "Since 2020 the buyer pays at most half the commission, which is 3.57 percent including VAT.",
};

function ruleSuggestion(rule: typeof NOTARY_SUGGESTION): Suggestion {
  return { ...rule, lowPercent: null, highPercent: null, preliminary: false };
}

/** The suggestions the desk offers, given a market snapshot. */
export function suggestionsFor(snapshot: MarketSnapshot | null): Suggestions {
  const rate = snapshot?.rates ? suggestInterestRate(snapshot.rates) : null;
  const interest: Suggestion | null = rate
    ? {
        value: rate.value,
        asOf: rate.asOf,
        source: rate.source,
        lowPercent: rate.lowPercent,
        highPercent: rate.highPercent,
        preliminary: rate.preliminary,
        detail: interestDetail(rate, snapshot?.rates?.secured10yRangeMonths ?? 0),
      }
    : null;
  return {
    interest,
    notary: ruleSuggestion(NOTARY_SUGGESTION),
    register: ruleSuggestion(REGISTER_SUGGESTION),
    commission: ruleSuggestion(COMMISSION_SUGGESTION),
    constructionCostIndex: indexSuggestion(snapshot?.construction ?? null),
    energy: energySuggestions(snapshot?.energy ?? null, snapshot?.oil ?? null),
  };
}

/** The construction price index on offer, already converted to the base the cost method uses. */
function indexSuggestion(index: ConstructionIndex | null): Suggestion | null {
  if (!index) return null;
  return {
    value: index.value,
    asOf: index.asOf,
    source: index.source,
    lowPercent: null,
    highPercent: null,
    preliminary: false,
    detail: `The construction price index for residential buildings was ${index.value.toFixed(1)} in ${index.asOf}, converted to 2010 = 100.`,
  };
}

/**
 * The heating rates on offer.
 *
 * Electricity, gas and heating oil have a published household price, so only those three get a
 * suggestion. District heat and biomass are the owner's own figures, and the desk offers no market
 * one for them.
 */
function energySuggestions(
  prices: EnergyPrices | null,
  oil: HeatingOilPrice | null,
): Partial<Record<EnergyRate, Suggestion>> {
  const suggestions: Partial<Record<EnergyRate, Suggestion>> = {};
  if (oil) {
    const litres = oil.eurPer1000Litres.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    suggestions.oil = {
      value: oil.eurPerKwh,
      asOf: oil.asOf,
      source: oil.source,
      lowPercent: null,
      highPercent: null,
      preliminary: false,
      detail: `Heating oil cost ${litres} EUR per 1,000 litres in Germany on ${oil.asOf}, including taxes. At ${KWH_PER_LITRE} kWh per litre that is ${(oil.eurPerKwh * 100).toFixed(2)} cents per kWh.`,
    };
  }
  if (prices?.electricityEurPerKwh != null) {
    suggestions.electric = {
      value: prices.electricityEurPerKwh,
      asOf: prices.electricityAsOf,
      source: prices.source,
      lowPercent: null,
      highPercent: null,
      preliminary: false,
      detail: `Households paid an average of ${(prices.electricityEurPerKwh * 100).toFixed(2)} cents per kWh for electricity in ${prices.electricityAsOf}, including taxes and levies. A heat pump, an electric heater and night storage all burn electricity at this rate.`,
    };
  }
  if (prices?.gasEurPerKwh != null) {
    suggestions.gas = {
      value: prices.gasEurPerKwh,
      asOf: prices.gasAsOf,
      source: prices.source,
      lowPercent: null,
      highPercent: null,
      preliminary: false,
      detail: `Households paid an average of ${(prices.gasEurPerKwh * 100).toFixed(2)} cents per kWh for gas in ${prices.gasAsOf}, including taxes and levies. Biogas is sold at the gas rate.`,
    };
  }
  return suggestions;
}

/** A sentence the desk shows under the interest field. */
function interestDetail(rate: RateSuggestion, months: number): string {
  const period = rate.asOf ? rate.asOf : "the latest month";
  const band =
    rate.lowPercent != null && rate.highPercent != null && rate.highPercent > rate.lowPercent && months > 1
      ? ` It has moved between ${rate.lowPercent.toFixed(2)} and ${rate.highPercent.toFixed(2)} percent over the last ${months} months.`
      : "";
  const provisional = rate.preliminary ? " This figure is provisional and will be revised." : "";
  return `The average effective rate for new residential mortgages of 10 years or more, secured by a lien, was ${rate.value.toFixed(2)} percent in ${period}.${band}${provisional}`;
}

function provenanceFor(suggestion: Suggestion): Provenance {
  return { source: "market", asOf: suggestion.asOf || null, note: suggestion.source };
}

/**
 * Accept a suggestion. The value becomes a `market` value, so a later refresh may move it again.
 */
export function applySuggestion(assumptions: Assumptions, field: MarketField, suggestion: Suggestion | null): Assumptions {
  if (!suggestion) return assumptions;
  const next: Assumptions = { ...assumptions };
  if (field === "interest") {
    next.interestPercent = suggestion.value;
    next.interestProvenance = provenanceFor(suggestion);
  } else if (field === "notary") {
    next.notaryPercent = suggestion.value;
    next.notaryProvenance = provenanceFor(suggestion);
  } else if (field === "register") {
    next.registerPercent = suggestion.value;
    next.registerProvenance = provenanceFor(suggestion);
  } else if (field === "commission") {
    next.fallbackCommissionPercent = suggestion.value;
    next.commissionProvenance = provenanceFor(suggestion);
  } else if (field === "constructionCostIndex") {
    next.constructionCostIndex = suggestion.value;
    next.constructionCostIndexProvenance = provenanceFor(suggestion);
  } else {
    next.energyRates = { ...next.energyRates, [field]: suggestion.value };
    next.energyRates[`${field}Provenance` as EnergyRateProvenanceKey] = provenanceFor(suggestion);
  }
  return next;
}

/**
 * Mark a value as the owner's own, so a refresh leaves it alone.
 */
export function pinField(assumptions: Assumptions, field: MarketField): Assumptions {
  const next: Assumptions = { ...assumptions };
  const provenance: Provenance = { source: "user", asOf: null, note: null };
  if (field === "interest") next.interestProvenance = provenance;
  else if (field === "notary") next.notaryProvenance = provenance;
  else if (field === "register") next.registerProvenance = provenance;
  else if (field === "commission") next.commissionProvenance = provenance;
  else if (field === "constructionCostIndex") next.constructionCostIndexProvenance = provenance;
  else {
    next.energyRates = { ...next.energyRates };
    next.energyRates[`${field}Provenance` as EnergyRateProvenanceKey] = provenance;
  }
  return next;
}

/**
 * Move the values a refresh is allowed to move.
 *
 * A `user` value is never touched: the owner typed it. A `builtin` value is not touched either,
 * because a score that changes because a statistic was revised is a score nobody can explain. Only
 * a value the owner accepted from the market follows the market.
 */
export function refreshAssumptions(assumptions: Assumptions, suggestions: Suggestions): Assumptions {
  const next: Assumptions = { ...assumptions };
  if (assumptions.interestProvenance.source === "market" && suggestions.interest) {
    next.interestPercent = suggestions.interest.value;
    next.interestProvenance = provenanceFor(suggestions.interest);
  }
  if (assumptions.notaryProvenance.source === "market" && suggestions.notary) {
    next.notaryPercent = suggestions.notary.value;
    next.notaryProvenance = provenanceFor(suggestions.notary);
  }
  if (assumptions.registerProvenance.source === "market" && suggestions.register) {
    next.registerPercent = suggestions.register.value;
    next.registerProvenance = provenanceFor(suggestions.register);
  }
  if (assumptions.commissionProvenance.source === "market" && suggestions.commission) {
    next.fallbackCommissionPercent = suggestions.commission.value;
    next.commissionProvenance = provenanceFor(suggestions.commission);
  }
  if (assumptions.constructionCostIndexProvenance.source === "market" && suggestions.constructionCostIndex) {
    next.constructionCostIndex = suggestions.constructionCostIndex.value;
    next.constructionCostIndexProvenance = provenanceFor(suggestions.constructionCostIndex);
  }
  // A heating rate follows the market only when the owner accepted one and the feed still has it.
  next.energyRates = { ...next.energyRates };
  for (const rate of ENERGY_RATES) {
    const suggestion = suggestions.energy[rate];
    if (!suggestion) continue;
    if (next.energyRates[`${rate}Provenance`].source !== "market") continue;
    next.energyRates[rate] = suggestion.value;
    next.energyRates[`${rate}Provenance`] = provenanceFor(suggestion);
  }
  return next;
}

/** Which GENESIS figures are missing, when the rates themselves were read. */
export function genesisNote(
  energy: EnergyPrices | null,
  construction: ConstructionIndex | null,
  account: boolean,
  lastKnownInUse = false,
): string | null {
  if (!account) {
    return "No GENESIS account is configured, so there are no electricity and gas prices and no construction price index. Set DESTATIS_API_TOKEN to add them.";
  }
  const missing = [energy ? null : "energy prices", construction ? null : "construction price index"].filter(Boolean);
  if (missing.length === 0) return null;
  const lastKnown = lastKnownInUse ? " The last known values are still in use." : "";
  return `The ${missing.join(" and the ")} could not be read.${lastKnown} The rates are current.`;
}

/**
 * Read the market data. The rates and the oil price need no account. The household energy prices
 * and the construction price index need a GENESIS account, and without one only those are missing.
 */
export async function readMarketSnapshot(
  credentials: GenesisCredentials | null,
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<MarketSnapshot & { failures: GenesisFailure[] }> {
  const failures: GenesisFailure[] = [];
  const failed = (failure: GenesisFailure) => failures.push(failure);
  const [rates, energy, oil, construction] = await Promise.all([
    fetchMarketRates(fetcher, now).catch(() => null),
    fetchEnergyPrices(credentials, fetcher, now, failed).catch(() => null),
    fetchHeatingOilPrice(fetcher, now),
    fetchConstructionIndex(credentials, fetcher, now, failed).catch(() => null),
  ]);
  const note = !rates && !energy && !oil && !construction
    ? "The market data could not be read. The last known values are still in use."
    : rates
      ? genesisNote(energy, construction, credentials != null)
      : null;
  return { rates, energy, oil, construction, fetchedAt: now.toISOString(), note, failures };
}

export type { ConstructionIndex, EnergyPrices, HeatingOilPrice, MarketRates, RateSuggestion };
