/**
 * Which facts of a listing the user corrected, and what the portal last stated for each. An entry means "the user
 * corrected this field": a full save keeps the stored value, and setting the portal's value again removes the entry.
 * Stored in `listings.corrections_json`. The price and the cold rent are not covered, because the price history needs
 * the portal's price to keep moving.
 */
import { precisionOf, samePoint } from "./point.js";

const NUMBER_FACTS = [
  "livingAreaM2",
  "plotAreaM2",
  "rooms",
  "yearBuilt",
  "condoFeeEur",
  "commissionPercent",
  "energyKwh",
  "yearRefurbished",
] as const;
const TEXT_FACTS = [
  "city",
  "district",
  "state",
  "propertyType",
  "energyClass",
  "energySource",
  "heatingSystem",
  "street",
  "postalCode",
] as const;

/** The covered facts that are one column each. The point is the one that is not. */
export const COLUMN_FACTS = [...NUMBER_FACTS, ...TEXT_FACTS] as const;

export type ColumnFact = (typeof COLUMN_FACTS)[number];
export type FactValue = number | string | null;
export type PointValue = { latitude: number; longitude: number; locationPrecision: "exact" | "approximate" | null };

export type Corrections = Partial<Record<ColumnFact, { portal: FactValue }>> & { point?: { portal: PointValue | null } };

/** The covered columns as a row, a checked patch or a parsed save holds them. */
export type FactColumns = Partial<Record<ColumnFact, FactValue>> & {
  latitude?: number | null;
  longitude?: number | null;
  locationPrecision?: string | null;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

/** `undefined` for anything that is not a point or an explicit null. */
function readPoint(value: unknown): PointValue | null | undefined {
  if (value === null) return null;
  if (!isObject(value)) return undefined;
  const { latitude, longitude, locationPrecision } = value;
  if (typeof latitude !== "number" || !Number.isFinite(latitude)) return undefined;
  if (typeof longitude !== "number" || !Number.isFinite(longitude)) return undefined;
  return { latitude, longitude, locationPrecision: typeof locationPrecision === "string" ? precisionOf(locationPrecision) : null };
}

/** Tolerant: an unreadable column or entry counts as no correction. */
export function parseCorrections(json: string | null | undefined): Corrections {
  let stored: unknown = null;
  try {
    stored = json ? JSON.parse(json) : null;
  } catch {
    return {};
  }
  if (!isObject(stored)) return {};
  const found: Corrections = {};
  const read = (facts: readonly ColumnFact[], type: "number" | "string") => {
    for (const fact of facts) {
      const entry = stored[fact];
      if (!isObject(entry)) continue;
      const portal = entry.portal;
      if (portal === null || typeof portal === type) found[fact] = { portal: portal as FactValue };
    }
  };
  read(NUMBER_FACTS, "number");
  read(TEXT_FACTS, "string");
  if (isObject(stored.point)) {
    const portal = readPoint(stored.point.portal);
    if (portal !== undefined) found.point = { portal };
  }
  return found;
}

/** `null` when nothing is corrected. */
export function serializeCorrections(corrections: Corrections): string | null {
  return Object.keys(corrections).length > 0 ? JSON.stringify(corrections) : null;
}

function pointOf(row: FactColumns): PointValue | null {
  if (row.latitude == null || row.longitude == null) return null;
  return { latitude: row.latitude, longitude: row.longitude, locationPrecision: precisionOf(row.locationPrecision ?? null) };
}

/** By the coordinates alone. The precision says how good a point is, not where it is. */
function samePlace(left: PointValue | null, right: PointValue | null): boolean {
  if (!left || !right) return left === right;
  return samePoint(left.latitude, left.longitude, right.latitude, right.longitude);
}

/**
 * The entries after the user changed a listing from `before` to `after`. A first change remembers the value before, a
 * later one keeps it, and going back to it removes the entry. `restoredPrecision` is set when the point went back: the
 * caller stores the portal's precision, not the "exact" a moved point gets.
 */
export function correctionsAfterPatch(
  stored: Corrections,
  before: FactColumns,
  after: FactColumns,
): { corrections: Corrections; restoredPrecision?: PointValue["locationPrecision"] } {
  const corrections: Corrections = { ...stored };
  for (const fact of COLUMN_FACTS) {
    const previous = before[fact] ?? null;
    const next = after[fact] ?? null;
    const entry = corrections[fact];
    if (entry) {
      if (next === entry.portal) delete corrections[fact];
    } else if (next !== previous) {
      corrections[fact] = { portal: previous };
    }
  }
  const previous = pointOf(before);
  const next = pointOf(after);
  if (samePlace(previous, next)) return { corrections };
  const entry = corrections.point;
  if (!entry) {
    corrections.point = { portal: previous };
  } else if (samePlace(entry.portal, next)) {
    delete corrections.point;
    return { corrections, restoredPrecision: entry.portal?.locationPrecision ?? null };
  }
  return { corrections };
}

/** An empty city and the type "other" are what the parser puts in for a page that named neither. */
function stated(fact: ColumnFact, value: FactValue): boolean {
  if (value === null) return false;
  if (fact === "city") return value !== "";
  if (fact === "propertyType") return value !== "other";
  return true;
}

/**
 * The entries after a full save, and the facts whose stored value the save must not overwrite. A stated value becomes
 * what the portal says now; a missing one changes nothing, since a half-read page must not erase it. When the save
 * states the corrected value, portal and user agree and the entry goes.
 */
export function correctionsAfterSave(
  stored: Corrections,
  current: FactColumns,
  incoming: FactColumns,
): { corrections: Corrections; held: ReadonlySet<ColumnFact | "point"> } {
  const corrections: Corrections = { ...stored };
  const held = new Set<ColumnFact | "point">();
  for (const fact of COLUMN_FACTS) {
    if (!corrections[fact]) continue;
    const next = incoming[fact] ?? null;
    if (!stated(fact, next)) {
      held.add(fact);
    } else if (next === (current[fact] ?? null)) {
      delete corrections[fact];
    } else {
      corrections[fact] = { portal: next };
      held.add(fact);
    }
  }
  if (corrections.point) {
    const next = pointOf(incoming);
    if (!next) {
      held.add("point");
    } else if (samePlace(pointOf(current), next)) {
      delete corrections.point;
    } else {
      corrections.point = { portal: next };
      held.add("point");
    }
  }
  return { corrections, held };
}
