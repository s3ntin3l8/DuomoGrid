/**
 * Comparison value (Vergleichswert): living area times what similar homes go for per m², plus parking.
 * It is an estimate for a purchase. The owner's figure wins over the published district sale band,
 * which wins over the asking prices of saved listings.
 */
import { bandRange } from "../analyze.js";
import { cohortSummary, type CohortRow } from "../compare.js";
import type { DistrictSaleBand } from "../district-band.js";
import { roundEuro } from "../reference.js";
import type { PropertyType } from "../types.js";
import { roundToThousand } from "./round.js";

/** Fewer saved listings than this give no median. */
const MIN_COMPARABLES = 3;

export type ComparisonInput = {
  subject: { id: number | string; city: string; propertyType: PropertyType; livingAreaM2: number | null };
  /** The owner's own EUR/m², for example from the local expert committee's report. */
  ownerEurPerM2: number | null;
  saleBand: DistrictSaleBand | null;
  /** Saved listings. Rentals, other cities and types, and the subject itself are ignored. */
  rows: (CohortRow & { id: number | string })[];
  /** The stated price of all parking spaces together, as `Analysis.parkingEur`. */
  parkingEur: number | null;
};

export type ComparisonMissing = "livingAreaM2" | "eurPerM2";

type Steps = { livingAreaM2: number; parkingEur: number | null };
type Range = { low: number | null; high: number | null };

export type ComparisonValue =
  | { value: null; missing: ComparisonMissing[] }
  | (Steps & { basis: "owner"; value: number; eurPerM2: number; homeEur: number })
  /** A published range of sale prices. No midpoint is made up, and an open end is null. */
  | (Steps & { basis: "salePrices"; value: Range; eurPerM2: Range; homeEur: Range; band: DistrictSaleBand })
  /** The median of asking prices, which are usually higher than sale prices. */
  | (Steps & { basis: "askingPrices"; value: number; eurPerM2: number; homeEur: number; count: number });

function positive(value: number | null): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

function askingMedian(input: ComparisonInput): { eurPerM2: number; count: number } | null {
  const { subject } = input;
  const others = input.rows.filter((row) => row.id !== subject.id);
  const { count, medianEurPerM2 } = cohortSummary({ ...subject, offer: "buy", priceEur: null, coldRentEur: null }, others);
  return count >= MIN_COMPARABLES && medianEurPerM2 != null ? { eurPerM2: medianEurPerM2, count } : null;
}

export function comparisonValue(input: ComparisonInput): ComparisonValue {
  const { livingAreaM2, propertyType } = input.subject;
  const owner = positive(input.ownerEurPerM2) ? input.ownerEurPerM2 : null;
  // A band is published per kind of home, so one of the other kind does not apply.
  const band = input.saleBand?.kind === propertyType ? input.saleBand : null;
  const range = owner == null && band ? bandRange(band.band) : null;
  const asking = owner == null && !range ? askingMedian(input) : null;

  const missing: ComparisonMissing[] = [];
  if (!positive(livingAreaM2)) missing.push("livingAreaM2");
  if (owner == null && !range && !asking) missing.push("eurPerM2");
  if (!positive(livingAreaM2) || missing.length > 0) return { value: null, missing };

  const parking = positive(input.parkingEur) ? input.parkingEur : null;
  const home = (eurPerM2: number) => roundEuro(livingAreaM2 * eurPerM2);
  const total = (eurPerM2: number) => roundToThousand(livingAreaM2 * eurPerM2 + (parking ?? 0));
  const steps: Steps = { livingAreaM2, parkingEur: parking == null ? null : roundEuro(parking) };

  if (range && band) {
    const each = (end: number | null, of: (eurPerM2: number) => number) => (end == null ? null : of(end));
    return {
      ...steps,
      basis: "salePrices",
      value: { low: each(range.floor, total), high: each(range.ceiling, total) },
      eurPerM2: { low: range.floor, high: range.ceiling },
      homeEur: { low: each(range.floor, home), high: each(range.ceiling, home) },
      band,
    };
  }
  if (owner != null) return { ...steps, basis: "owner", value: total(owner), eurPerM2: owner, homeEur: home(owner) };
  // Unreachable, it only narrows the type: with no owner's figure and no band, an empty `missing` means there is a median.
  if (!asking) return { value: null, missing: ["eurPerM2"] };
  return { ...steps, basis: "askingPrices", value: total(asking.eurPerM2), eurPerM2: asking.eurPerM2, homeEur: home(asking.eurPerM2), count: asking.count };
}
