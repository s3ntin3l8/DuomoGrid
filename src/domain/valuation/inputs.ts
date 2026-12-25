/**
 * What the owner knows about a home and the exposé does not say, stored as `listings.valuation_json`.
 * One rule per key, used both to read the stored JSON and to check a PATCH.
 */
import { isRentIndexChoice, type RentIndexChoice } from "./rent-index.js";
import type { Attic, HouseKind, Storeys } from "./tables.js";

export type ValuationInputs = {
  landEurPerM2: number | null;
  /** Co-ownership share (Miteigentumsanteil), above 0 and at most 1. */
  ownershipShare: number | null;
  grossFloorAreaM2: number | null;
  outdoorWorksEur: number | null;
  kind: HouseKind | null;
  storeys: Storeys | null;
  cellar: boolean | null;
  attic: Attic | null;
  standardLevel: number | null;
  modernisationPoints: number | null;
  costMarketFactor: number | null;
  yieldPercent: number | null;
  rentEurPerM2: number | null;
  parkingRentEur: number | null;
  homes: number | null;
  comparableEurPerM2: number | null;
  sourceNote: string | null;
  /** The Mietspiegel features of this home. Checked against the stored index where it is written. */
  rentIndex: RentIndexChoice | null;
};

export type ValuationKey = keyof ValuationInputs;

const SOURCE_NOTE_MAX = 200;

type Rule<T> = { expects: string; accepts: (value: unknown) => value is T };

function numberWhere(expects: string, test: (value: number) => boolean): Rule<number> {
  return { expects, accepts: (value): value is number => typeof value === "number" && Number.isFinite(value) && test(value) };
}

function oneOf<T>(expects: string, allowed: readonly T[]): Rule<T> {
  return { expects, accepts: (value): value is T => allowed.includes(value as T) };
}

const positive = numberWhere("a positive number", (value) => value > 0);
const notNegative = numberWhere("a number of 0 or more", (value) => value >= 0);

const RULES: { [K in ValuationKey]: Rule<NonNullable<ValuationInputs[K]>> } = {
  landEurPerM2: positive,
  ownershipShare: numberWhere("above 0 and at most 1", (value) => value > 0 && value <= 1),
  grossFloorAreaM2: positive,
  outdoorWorksEur: notNegative,
  kind: oneOf<HouseKind>("detached, end or middle", ["detached", "end", "middle"]),
  storeys: oneOf<Storeys>("1 or 2", [1, 2]),
  cellar: oneOf<boolean>("true or false", [true, false]),
  attic: oneOf<Attic>("converted, unconverted or flat", ["converted", "unconverted", "flat"]),
  standardLevel: numberWhere("from 1 to 5", (value) => value >= 1 && value <= 5),
  modernisationPoints: numberWhere("a whole number from 0 to 20", (value) => Number.isInteger(value) && value >= 0 && value <= 20),
  costMarketFactor: numberWhere("from 0.1 to 5", (value) => value >= 0.1 && value <= 5),
  yieldPercent: numberWhere("above 0 and at most 15", (value) => value > 0 && value <= 15),
  rentEurPerM2: positive,
  parkingRentEur: notNegative,
  homes: numberWhere("a positive whole number", (value) => Number.isSafeInteger(value) && value > 0),
  comparableEurPerM2: positive,
  sourceNote: {
    expects: `text of at most ${SOURCE_NOTE_MAX} characters`,
    accepts: (value): value is string => typeof value === "string" && value.trim() !== "" && value.length <= SOURCE_NOTE_MAX,
  },
  rentIndex: { expects: "an id and a list of option keys", accepts: isRentIndexChoice },
};

export const VALUATION_KEYS = Object.keys(RULES) as ValuationKey[];

function isObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

/** The stored inputs, field by field. A field that cannot be read is `null`. */
export function parseValuation(json: string | null): ValuationInputs {
  let body: unknown = null;
  if (json) {
    try {
      body = JSON.parse(json);
    } catch {
      body = null;
    }
  }
  const source = isObject(body) ? body : {};
  return Object.fromEntries(
    VALUATION_KEYS.map((key) => [key, RULES[key].accepts(source[key]) ? source[key] : null]),
  ) as ValuationInputs;
}

/**
 * The column a PATCH writes. `valuation` is merged key by key: `null` clears a key and `valuation: null`
 * clears all of them. An empty `sourceNote` clears it too. A body without `valuation` changes nothing.
 */
export function readValuationPatch(
  body: Record<string, unknown>,
  row: { offer: string; valuationJson: string | null },
): { ok: true; changes: { valuationJson?: string | null } } | { ok: false; error: string } {
  if (!Object.prototype.hasOwnProperty.call(body, "valuation")) return { ok: true, changes: {} };
  if (row.offer === "rent") return { ok: false, error: "A rental has no value estimate." };
  const patch = body.valuation;
  if (patch === null) return { ok: true, changes: { valuationJson: null } };
  if (!isObject(patch)) return { ok: false, error: "valuation must be an object, or null." };

  const next: Record<string, unknown> = parseValuation(row.valuationJson);
  const unknown = Object.keys(patch).find((name) => !VALUATION_KEYS.includes(name as ValuationKey));
  if (unknown !== undefined) return { ok: false, error: `valuation has no field "${unknown}".` };
  // Walk the known keys, so a name from the request never picks the property that is written.
  for (const key of VALUATION_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
    const value = patch[key];
    const rule: Rule<unknown> = RULES[key];
    if (value === null || (key === "sourceNote" && typeof value === "string" && value.trim() === "")) next[key] = null;
    else if (rule.accepts(value)) next[key] = value;
    else return { ok: false, error: `valuation.${key} must be ${rule.expects}, or null.` };
  }
  const kept = Object.entries(next).filter(([, value]) => value != null);
  return { ok: true, changes: { valuationJson: kept.length ? JSON.stringify(Object.fromEntries(kept)) : null } };
}
