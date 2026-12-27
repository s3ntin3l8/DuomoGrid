import type { Assumptions, EnergyRate, Provenance, Suggestion, Suggestions } from "../api";
import type { Message } from "../i18n";

/** The fields that can follow the market. */
export type MarketField = "interest" | "notary" | "register" | "commission" | "constructionCostIndex" | EnergyRate;

/**
 * The heating rates, in the order they are shown. The texts are `field.<fuel>` and `fuel.<fuel>`.
 *
 * The first five cover the eight fuels the analysis knows: a heat pump, an electric heater and
 * night storage all burn electricity, and biogas is sold as gas. The last rate stands in for a
 * home that names no fuel at all.
 */
export const ENERGY_FIELDS: EnergyRate[] = ["electric", "gas", "district", "oil", "biomass", "unknown"];

/** What a section reads and changes. */
export interface Draft {
  draft: Assumptions;
  set: <K extends keyof Assumptions>(key: K, value: Assumptions[K]) => void;
}

/** What a section with market-ish fields needs as well. */
export interface MarketDraft extends Draft {
  suggestions: Suggestions;
  setValueOf: (field: MarketField, value: number) => void;
  accept: (field: MarketField, suggestion: Suggestion) => void;
  pin: (field: MarketField) => void;
}

/** The value of a market-ish field, whatever kind it is. */
export function valueOf(draft: Assumptions, field: MarketField): number | null {
  if (field === "constructionCostIndex") return draft.constructionCostIndex;
  if (field === "interest") return draft.interestPercent;
  if (field === "notary") return draft.notaryPercent;
  if (field === "register") return draft.registerPercent;
  if (field === "commission") return draft.fallbackCommissionPercent;
  return draft.energyRates[field];
}

/** Where a market-ish field's value came from. */
export function provenanceOf(draft: Assumptions, field: MarketField): Provenance {
  if (field === "interest") return draft.interestProvenance;
  if (field === "notary") return draft.notaryProvenance;
  if (field === "register") return draft.registerProvenance;
  if (field === "commission") return draft.commissionProvenance;
  if (field === "constructionCostIndex") return draft.constructionCostIndexProvenance;
  return draft.energyRates[`${field}Provenance`];
}

export function suggestionOf(suggestions: Suggestions, field: MarketField): Suggestion | null {
  if (field === "interest" || field === "notary" || field === "register" || field === "commission" || field === "constructionCostIndex") {
    return suggestions[field] ?? null;
  }
  return suggestions.energy?.[field] ?? null;
}

/**
 * Whether the figure on offer differs from the value. The fields carry different scales: a rate in
 * percent and a price per kWh. A relative comparison says "different" for both without a threshold
 * per scale. The construction price index is the exception: it is published to one decimal, and a
 * step of 0.1 on 200 is below that threshold.
 */
export function differs(suggestion: Suggestion | null, value: number | null, field?: MarketField): boolean {
  if (value == null) return suggestion != null;
  // Half a step, so that float noise in a difference of 0.1 does not matter.
  if (field === "constructionCostIndex") return suggestion != null && Math.abs(suggestion.value - value) >= 0.05;
  return suggestion != null && Math.abs(suggestion.value - value) > Math.max(Math.abs(value), Math.abs(suggestion.value)) * 0.001;
}

/** Why a typed number is not taken, or null when it is. The server would replace such a figure with a default. */
export type Check = (value: number) => Message | null;

export const notNegative: Check = (value) => (value >= 0 ? null : { key: "settings.notNegative" });
export const positive: Check = (value) => (value > 0 ? null : { key: "settings.positive" });

/** Above 0 and at most `max`. */
export function positiveUpTo(max: number): Check {
  return (value) => (value > 0 && value <= max ? null : { key: "settings.positiveUpTo", params: { max } });
}

/** From `min` to `max`; `open` leaves `min` itself out. */
export function between(min: number, max: number, open = false): Check {
  return (value) => ((open ? value > min : value >= min) && value <= max ? null : { key: "settings.between", params: { min: open ? 1 : min, max } });
}

export const yearly: Check = (value) => (value > -100 && value <= 1000 ? null : { key: "settings.between", params: { min: -99, max: 1000 } });
