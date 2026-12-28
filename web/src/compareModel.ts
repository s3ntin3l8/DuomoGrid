/** What the comparison says and ranks, without any drawing. */
import { purchaseOf } from "../../src/domain/compare";
import { rentVsBuy } from "../../src/domain/rent-vs-buy";
import type { Assumptions, DeskListing, Flag } from "./api";
import { eur } from "./format";
import { t } from "./i18n";
import { shownScore } from "./mapModel";

export type CompareColumn = {
  id: string;
  name: string;
  rent: boolean;
  /** Null for a rental, a plot and anything else without a score. */
  score: number | null;
  /** What a month costs in all. Null when any part of it is unknown. */
  monthlyEur: number | null;
  /** The known part of a month, at least what it costs. Null when nothing is known. */
  knownEur: number | null;
  /** The owner's share of a multi-family house after its rents. It is what stands against the limit. */
  ownShareEur: number | null;
};

/** A month: of a purchase the loan and the running costs, of a rental the warm rent. */
export function monthlyOf(row: DeskListing): { total: number | null; known: number | null } {
  if (row.listing.offer === "rent") {
    const { warmRentEur, coldRentEur, priceEur } = row.listing;
    return { total: warmRentEur, known: warmRentEur ?? coldRentEur ?? priceEur };
  }
  const { monthlyTotal, monthlyPartial } = row.analysis;
  // The server counts an unstated ground rent as 0 in its total, so the total is then only what is known.
  // `monthlyRunning` is null whenever a running cost is unknown, that one included. Unlike `row.listing`, the
  // analysis also holds what the server read from the description, on a list row too.
  const total = row.analysis.monthlyRunning == null ? null : monthlyTotal;
  return { total, known: monthlyTotal ?? monthlyPartial };
}

/** A purchase's running costs: the sum of the known parts, and whether that is all of them. */
export function runningOf(row: DeskListing): { value: number | null; partial: boolean } {
  if (row.listing.offer === "rent") return { value: null, partial: false };
  const { analysis } = row;
  // The analysis leaves a part that does not apply to this home null, and a ground rent of 0 says nothing about it.
  const parts = [
    analysis.heatingCountedInCondoFee ? null : analysis.monthlyHeating,
    analysis.monthlyCondoFee,
    analysis.monthlyGroundRent || null,
    analysis.monthlyMaintenance,
    analysis.monthlyInsurance,
    analysis.monthlyPropertyTax,
  ];
  const known = parts.filter((part): part is number => part != null);
  return {
    value: known.length ? known.reduce((sum, part) => sum + part, 0) : null,
    partial: (!analysis.heatingCountedInCondoFee && analysis.monthlyHeating == null) || analysis.monthlyRunning == null,
  };
}

export function columnOf(row: DeskListing): CompareColumn {
  const { total, known } = monthlyOf(row);
  return { id: row.id, name: row.listing.title, rent: row.listing.offer === "rent", score: shownScore(row), monthlyEur: total, knownEur: known, ownShareEur: row.listing.offer === "rent" ? null : row.analysis.monthlyOwnShareEur };
}

function joined(names: string[]): string {
  if (names.length < 2) return names.join("");
  return t("compare.and", { first: names.slice(0, -1).join(", "), last: names[names.length - 1]! });
}

/** What is over the limit by, when even the known part of a month is. */
function overBy(column: CompareColumn, limit: number): number | null {
  const month = column.monthlyEur ?? column.knownEur;
  return month != null && month > limit ? month - limit : null;
}

function cheapest(columns: CompareColumn[]): { names: string[]; amount: number } | null {
  const known = columns.filter((column) => column.monthlyEur != null);
  if (!known.length) return null;
  const amount = Math.min(...known.map((column) => column.monthlyEur!));
  return { names: known.filter((column) => column.monthlyEur === amount).map((column) => column.name), amount };
}

/**
 * The sentence over the comparison: which listings fit the monthly limit, and how far the best-scored one is over if it
 * does not. Without a limit it names the lowest monthly cost. A rental has no score, so with one among the columns only
 * the monthly costs are compared. A column whose month is unknown is named as such, and never counted as the cheapest.
 * With a rental, none is called the closest while one month is unknown, even one already known to be over the limit:
 * it may still be closer.
 */
export function compareVerdict(all: CompareColumn[], limit: number | null): string {
  // Against a limit a house with rents counts with its owner's share. Without one, the whole cost is compared.
  const columns = limit == null ? all : all.map((column) => (column.ownShareEur == null ? column : { ...column, monthlyEur: column.ownShareEur, knownEur: column.ownShareEur }));
  const rental = columns.some((column) => column.rent);
  const open = columns.filter((column) => column.monthlyEur == null);
  // Those that may still fit: a known part over the limit settles that one does not.
  const unsettled = open.filter((column) => limit == null || overBy(column, limit) == null);
  const sentences: string[] = [];
  if (limit == null) {
    const low = cheapest(columns);
    if (low) {
      const several = columns.filter((column) => column.monthlyEur != null).length > 1;
      const key = low.names.length > 1 ? "compare.verdict.lowestMany" : several ? "compare.verdict.lowest" : "compare.verdict.only";
      sentences.push(t(key, { names: joined(low.names), amount: eur(low.amount) }));
    }
  } else {
    const fits = columns.filter((column) => column.monthlyEur != null && column.monthlyEur <= limit);
    const amount = eur(limit);
    if (fits.length === columns.length) {
      sentences.push(t(fits.length === 1 ? "compare.verdict.fits" : "compare.verdict.fitAll", { names: joined(fits.map((c) => c.name)), count: fits.length, limit: amount }));
    } else if (fits.length === 1) {
      // "Only" would claim that no unknown month fits.
      sentences.push(t(unsettled.length ? "compare.verdict.fits" : "compare.verdict.fitsOnly", { names: fits[0]!.name, limit: amount }));
    } else if (fits.length > 1) {
      sentences.push(t("compare.verdict.fitSome", { names: joined(fits.map((c) => c.name)), limit: amount }));
    } else if (unsettled.length < columns.length) {
      sentences.push(t(unsettled.length ? "compare.verdict.noneKnown" : "compare.verdict.none", { limit: amount }));
    }

    if (rental) {
      if (!fits.length && !open.length) {
        const low = cheapest(columns);
        if (low) sentences.push(t("compare.verdict.closest", { names: joined(low.names), amount: eur(low.amount - limit) }));
      }
    } else {
      const scored = columns.filter((column) => column.score != null);
      if (scored.length > 1) {
        const top = Math.max(...scored.map((column) => column.score!));
        const leaders = scored.filter((column) => column.score === top);
        // Of equals, one that fits speaks for them.
        const best = leaders.find((column) => fits.includes(column)) ?? leaders[0]!;
        const over = overBy(best, limit);
        if (over != null) {
          sentences.push(t(best.monthlyEur == null ? "compare.verdict.bestOverAtLeast" : "compare.verdict.bestOver", { name: best.name, amount: eur(over) }));
        } else if (fits.length !== 1 || !fits.includes(best)) {
          sentences.push(t("compare.verdict.best", { name: best.name }));
        }
      }
    }
  }
  // With a rental the monthly cost is all that is compared, so one without a total is named even when it is over.
  const unknown = rental && limit != null && !columns.some((column) => column.monthlyEur != null && column.monthlyEur <= limit) ? open : unsettled;
  if (unknown.length) sentences.push(t("compare.verdict.unknown", { names: joined(unknown.map((column) => column.name)) }));
  return sentences.join(" ");
}

/**
 * Which values of a row are the best of it. An unknown value is never one, and a row says nothing when fewer than two
 * values are known or the known ones are all equal.
 */
export function bestOf(values: (number | null)[], pick: "min" | "max"): boolean[] {
  const known = values.filter((value): value is number => value != null);
  if (known.length < 2 || new Set(known).size < 2) return values.map(() => false);
  const best = pick === "min" ? Math.min(...known) : Math.max(...known);
  return values.map((value) => value === best);
}

/** The flags that ask for a check, the gravest first. */
export function openPoints(flags: Flag[]): Flag[] {
  return [...flags.filter((flag) => flag.severity === "bad"), ...flags.filter((flag) => flag.severity === "warn")];
}

/**
 * Whether buying or renting is ahead after the horizon. Without trial figures the server's answer stands; with them the
 * same simulation runs again on the tried analysis. Null when it is not known.
 */
export function rentOrBuy(row: DeskListing, tried: Assumptions | null): { years: number; buying: boolean } | null {
  const rent = row.rentComparison;
  let horizon = rent?.horizon ?? null;
  if (tried) {
    const purchase = purchaseOf(row.analysis as Parameters<typeof purchaseOf>[0]);
    horizon =
      purchase && rent?.medianColdRentEur != null
        ? rentVsBuy({
            ...purchase,
            interestPercent: tried.interestPercent,
            termYears: tried.termYears,
            coldRentEur: rent.medianColdRentEur,
            horizonYears: tried.horizonYears,
            equityReturnPercent: tried.equityReturnPercent,
            appreciationPercent: tried.appreciationPercent,
            rentGrowthPercent: tried.rentGrowthPercent,
          })
        : null;
  }
  return horizon ? { years: horizon.horizonYears, buying: horizon.buyAdvantageEur >= 0 } : null;
}
