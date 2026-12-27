/**
 * What changed since the last visit: price steps, newly saved listings, listings that left the portal and market
 * figures that moved. `since` lives on
 * this device and only moves on the first visit or when the user marks everything as seen.
 */
import type { AssumptionsResponse, DeskListing, EnergyRate } from "./api";

const KEY = "duomo.lastVisit";
/** A step smaller than this is rounding, not a price change, as on the server. */
const EPSILON_EUR = 0.5;

export type MarketKey = "interest" | EnergyRate;
export type MarketValues = Partial<Record<MarketKey, number>>;

/** `market` holds the published figures already seen: they carry no time of their own that could be compared with `at`. */
export type LastVisit = { at: string; market: MarketValues };

export type Model = Pick<AssumptionsResponse, "assumptions" | "suggestions">;

type ListingChange = { id: string; title: string; priceEur: number | null; at: string };

export type Change =
  | (ListingChange & { kind: "drop" | "rise"; amountEur: number; priceEur: number })
  | (ListingChange & { kind: "saved" })
  | (ListingChange & { kind: "offline" })
  | { kind: "market"; key: MarketKey; value: number; inUse: number };

/** `null` for a missing or broken value. */
export function readLastVisit(): LastVisit | null {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at?: unknown; market?: unknown } | null;
    if (typeof stored?.at !== "string" || Number.isNaN(Date.parse(stored.at))) return null;
    const market = typeof stored.market === "object" && stored.market ? (stored.market as MarketValues) : {};
    return { at: new Date(stored.at).toISOString(), market };
  } catch {
    return null;
  }
}

export function writeLastVisit(visit: LastVisit) {
  try {
    localStorage.setItem(KEY, JSON.stringify(visit));
  } catch {
    // A browser that refuses to store it starts again on the next visit.
  }
}

/** The published figures on offer, each beside the value in use. Rules of thumb for the fees are not market figures. */
function offered(model: Model | null): { key: MarketKey; value: number; inUse: number }[] {
  if (!model) return [];
  const { assumptions, suggestions } = model;
  const found: { key: MarketKey; value: number; inUse: number }[] = [];
  if (suggestions.interest) found.push({ key: "interest", value: suggestions.interest.value, inUse: assumptions.interestPercent });
  for (const key of ["electric", "gas", "oil"] as const) {
    const suggestion = suggestions.energy?.[key];
    if (suggestion) found.push({ key, value: suggestion.value, inUse: assumptions.energyRates[key] });
  }
  return found;
}

/** Everything up to `now` as seen. A figure that is not on offer right now stays as it was last seen. */
export function seenNow(model: Model | null, previous: LastVisit | null, now: Date): LastVisit {
  const market: MarketValues = { ...previous?.market };
  for (const { key, value } of offered(model)) market[key] = value;
  return { at: now.toISOString(), market };
}

/** Listing changes newest first, then the market figures. Nothing without a `since`. */
export function changesSince(rows: DeskListing[], model: Model | null, since: LastVisit | null): Change[] {
  if (!since) return [];
  const listed: (ListingChange & Change)[] = [];
  for (const row of rows) {
    const about = { id: row.id, title: row.listing.title };
    if (row.createdAt > since.at) listed.push({ ...about, kind: "saved", priceEur: row.listing.priceEur, at: row.createdAt });
    if (row.offlineSince != null && row.offlineSince > since.at) {
      listed.push({ ...about, kind: "offline", priceEur: row.listing.priceEur, at: row.offlineSince });
    }
    // The history holds every saved price, where `observations` on the list stops at the newest twelve.
    const { points } = row.priceHistory;
    for (let index = 1; index < points.length; index += 1) {
      const before = points[index - 1];
      const after = points[index];
      // The portal's earlier price has no date, so the step from it cannot be placed in time.
      if (before.at == null || after.at == null || after.at <= since.at) continue;
      const step = after.priceEur - before.priceEur;
      if (Math.abs(step) <= EPSILON_EUR) continue;
      listed.push({ ...about, kind: step < 0 ? "drop" : "rise", amountEur: Math.abs(step), priceEur: after.priceEur, at: after.at });
    }
  }
  listed.sort((left, right) => right.at.localeCompare(left.at));
  const market = offered(model)
    .filter(({ key, value, inUse }) => value !== inUse && value !== since.market[key])
    .map((found) => ({ kind: "market" as const, ...found }));
  return [...listed, ...market];
}
