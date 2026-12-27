/**
 * The local comparative rent from a city's Mietspiegel: a base rent by living area (and sometimes year
 * built), plus or minus percentages. The tables are the owner's: none ships with the server. It is an
 * orientation for the value estimate, not legal advice, and it feeds no score, verdict, flag or maximum offer.
 */
import { fold, stateFromPostalCode } from "../reference.js";
import { STATES, type PropertyType, type StateId } from "../types.js";
import { areaRent, type CensusRentTable, type Point } from "./census-rent.js";

export type RentIndexRow = { areaFrom: number; areaTo: number; yearFrom?: number; yearTo?: number; eurPerM2: number };
export type RentIndexOption = {
  key: string;
  label: string;
  percent: number;
  yearFrom?: number;
  yearTo?: number;
  propertyTypes?: PropertyType[];
};
export type RentIndexGroup = { key: string; label: string; choose: "one" | "any"; options: RentIndexOption[] };

export type RentIndex = {
  id: string;
  name: string;
  state: StateId;
  municipalities: string[];
  validFrom: string;
  validUntil: string;
  source: string;
  area: { min: number; max: number };
  base: RentIndexRow[];
  groups: RentIndexGroup[];
  spread?: { lowPercent: number; highPercent: number };
  centre?: Point;
};

/** What the owner stores for one listing, as `valuation.rentIndex`. */
export type RentIndexChoice = { id: string; options: string[] };

export const MAX_RENT_INDEXES = 20;
const MAX_ROWS = 1000;
const MAX_GROUPS = 30;
const MAX_OPTIONS = 60;
const MAX_MUNICIPALITIES = 100;
const MIN_FLATS = 100;
const WARN_FROM_PERCENT = 10;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PROPERTY_TYPES: readonly PropertyType[] = ["apartment", "house", "multi", "other"];

export function isRentIndexChoice(value: unknown): value is RentIndexChoice {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { id, options, ...rest } = value as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    typeof id === "string" &&
    ID.test(id) &&
    Array.isArray(options) &&
    options.length <= MAX_GROUPS * MAX_OPTIONS &&
    options.every((key) => typeof key === "string" && key !== "" && key.length <= 100)
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------------------------------------------

class Invalid extends Error {}

function fail(place: string, expected: string): never {
  throw new Invalid(`${place}: ${expected}`);
}

function object(value: unknown, place: string, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(place, "must be an object.");
  const unknown = Object.keys(value).find((key) => !keys.includes(key));
  if (unknown !== undefined) fail(place, `unknown key "${unknown}".`);
  return value as Record<string, unknown>;
}

function list(value: unknown, place: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(place, `must be a list of ${min} to ${max} entries.`);
  return value;
}

function text(value: unknown, place: string, max = 200): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > max) fail(place, `must be text of 1 to ${max} characters.`);
  return value;
}

function number(value: unknown, place: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) fail(place, `must be a number from ${min} to ${max}.`);
  return value;
}

function date(value: unknown, place: string): string {
  const found = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  // `2026-02-30` rolls over to March, so the date has to read back as written.
  if (!found || Number.isNaN(found.getTime()) || found.toISOString().slice(0, 10) !== value) fail(place, "must be a date, YYYY-MM-DD.");
  return value as string;
}

function years(row: Record<string, unknown>, place: string): { yearFrom?: number; yearTo?: number } {
  const found: { yearFrom?: number; yearTo?: number } = {};
  for (const key of ["yearFrom", "yearTo"] as const) {
    if (row[key] === undefined) continue;
    const year = number(row[key], `${place}.${key}`, 1500, 2200);
    if (!Number.isInteger(year)) fail(`${place}.${key}`, "must be a whole year.");
    found[key] = year;
  }
  if (found.yearFrom != null && found.yearTo != null && found.yearFrom > found.yearTo) fail(place, "yearFrom is after yearTo.");
  return found;
}

function parseRow(value: unknown, place: string, area: RentIndex["area"]): RentIndexRow {
  const row = object(value, place, ["areaFrom", "areaTo", "yearFrom", "yearTo", "eurPerM2"]);
  const areaFrom = number(row.areaFrom, `${place}.areaFrom`, area.min, area.max);
  const areaTo = number(row.areaTo, `${place}.areaTo`, area.min, area.max);
  if (areaFrom >= areaTo) fail(place, "areaFrom must be below areaTo.");
  return { areaFrom, areaTo, ...years(row, place), eurPerM2: number(row.eurPerM2, `${place}.eurPerM2`, 1, 60) };
}

const yearText = (year: number, open: string) => (Number.isFinite(year) ? String(year) : open);

/**
 * The rows must cover the whole area range once, and in every area the same years once: no overlap, no gap.
 * The area is cut at every row's edge, and each slice is checked on its own.
 */
function checkCoverage(rows: RentIndexRow[], area: RentIndex["area"]): void {
  const edges = [...new Set([area.min, area.max, ...rows.flatMap((row) => [row.areaFrom, row.areaTo])])].sort((a, b) => a - b);
  let span: string | null = null;
  for (let i = 0; i + 1 < edges.length; i++) {
    const slice = `${edges[i]} to ${edges[i + 1]} m²`;
    const covering = rows
      .map((row, index) => ({ index, from: row.yearFrom ?? -Infinity, to: row.yearTo ?? Infinity, row }))
      .filter(({ row }) => row.areaFrom <= edges[i] && row.areaTo >= edges[i + 1])
      .sort((a, b) => a.from - b.from);
    if (!covering.length) fail("base", `gap: no row covers ${slice}.`);
    for (let j = 1; j < covering.length; j++) {
      const before = covering[j - 1];
      const after = covering[j];
      if (after.from <= before.to) fail(`base[${after.index}]`, `overlaps base[${before.index}] for ${slice}.`);
      if (after.from > before.to + 1) fail("base", `gap: no row covers the years ${before.to + 1} to ${after.from - 1} for ${slice}.`);
    }
    const own = `${yearText(covering[0].from, "any year")} to ${yearText(covering[covering.length - 1].to, "any year")}`;
    if (span != null && own !== span) fail("base", `gap: ${slice} covers the years ${own}, smaller areas cover ${span}.`);
    span = own;
  }
}

function parseOption(value: unknown, place: string): RentIndexOption {
  const row = object(value, place, ["key", "label", "percent", "yearFrom", "yearTo", "propertyTypes"]);
  const option: RentIndexOption = {
    key: text(row.key, `${place}.key`, 100),
    label: text(row.label, `${place}.label`),
    percent: number(row.percent, `${place}.percent`, -60, 100),
    ...years(row, place),
  };
  if (row.propertyTypes !== undefined) {
    option.propertyTypes = list(row.propertyTypes, `${place}.propertyTypes`, 1, PROPERTY_TYPES.length).map((type, i) => {
      if (!PROPERTY_TYPES.includes(type as PropertyType)) fail(`${place}.propertyTypes[${i}]`, `must be one of ${PROPERTY_TYPES.join(", ")}.`);
      return type as PropertyType;
    });
  }
  return option;
}

/** Chosen from the listing, not by the owner. */
function isAutomatic(option: RentIndexOption): boolean {
  return option.yearFrom !== undefined || option.yearTo !== undefined || option.propertyTypes !== undefined;
}

/** Whether one home could match both. */
function canBothApply(a: RentIndexOption, b: RentIndexOption): boolean {
  const years = (a.yearFrom ?? -Infinity) <= (b.yearTo ?? Infinity) && (b.yearFrom ?? -Infinity) <= (a.yearTo ?? Infinity);
  const types = !a.propertyTypes || !b.propertyTypes || a.propertyTypes.some((type) => b.propertyTypes!.includes(type));
  return years && types;
}

function parseGroups(value: unknown): RentIndexGroup[] {
  const groupKeys = new Set<string>();
  // Option keys are unique across the whole index, because a listing stores them as one flat list.
  const optionKeys = new Set<string>();
  return list(value, "groups", 0, MAX_GROUPS).map((entry, g) => {
    const place = `groups[${g}]`;
    const row = object(entry, place, ["key", "label", "choose", "options"]);
    const key = text(row.key, `${place}.key`, 100);
    if (groupKeys.has(key)) fail(`${place}.key`, `duplicate key "${key}".`);
    groupKeys.add(key);
    if (row.choose !== "one" && row.choose !== "any") fail(`${place}.choose`, 'must be "one" or "any".');
    const options = list(row.options, `${place}.options`, 1, MAX_OPTIONS).map((item, o) => {
      const option = parseOption(item, `${place}.options[${o}]`);
      if (optionKeys.has(option.key)) fail(`${place}.options[${o}].key`, `duplicate key "${option.key}".`);
      optionKeys.add(option.key);
      return option;
    });
    if (row.choose === "one") {
      options.forEach((option, o) => {
        const clash = options.slice(0, o).find((other) => isAutomatic(other) && isAutomatic(option) && canBothApply(other, option));
        if (clash) fail(`${place}.options[${o}]`, `overlaps "${clash.key}": only one option of this group can apply.`);
      });
    }
    return { key, label: text(row.label, `${place}.label`), choose: row.choose, options };
  });
}

function read(value: unknown): RentIndex {
  const row = object(value, "rent index", [
    "id", "name", "state", "municipalities", "validFrom", "validUntil", "source", "area", "base", "groups", "spread", "centre",
  ]);
  const id = text(row.id, "id", 64);
  if (!ID.test(id)) fail("id", "may hold lower-case letters, digits and hyphens.");
  const name = text(row.name, "name");
  if (!STATES.some((state) => state.id === row.state)) fail("state", `must be one of ${STATES.map((state) => state.id).join(", ")}.`);
  const municipalities = list(row.municipalities, "municipalities", 1, MAX_MUNICIPALITIES).map((item, i) => {
    const municipality = text(item, `municipalities[${i}]`);
    if (!fold(municipality)) fail(`municipalities[${i}]`, "must hold letters or digits.");
    return municipality;
  });
  const validFrom = date(row.validFrom, "validFrom");
  const validUntil = date(row.validUntil, "validUntil");
  if (validFrom > validUntil) fail("validUntil", "is before validFrom.");
  const source = text(row.source, "source", 500);
  const bounds = object(row.area, "area", ["min", "max"]);
  const area = { min: number(bounds.min, "area.min", 1, 1000), max: number(bounds.max, "area.max", 1, 1000) };
  if (area.min >= area.max) fail("area", "min must be below max.");
  const base = list(row.base, "base", 1, MAX_ROWS).map((item, i) => parseRow(item, `base[${i}]`, area));
  checkCoverage(base, area);
  const index: RentIndex = {
    id,
    name,
    state: row.state as StateId,
    municipalities,
    validFrom,
    validUntil,
    source,
    area,
    base,
    groups: parseGroups(row.groups),
  };
  if (row.spread !== undefined) {
    const spread = object(row.spread, "spread", ["lowPercent", "highPercent"]);
    index.spread = {
      lowPercent: number(spread.lowPercent, "spread.lowPercent", -60, 0),
      highPercent: number(spread.highPercent, "spread.highPercent", 0, 100),
    };
  }
  if (row.centre !== undefined) {
    const centre = object(row.centre, "centre", ["latitude", "longitude"]);
    index.centre = {
      latitude: number(centre.latitude, "centre.latitude", -90, 90),
      longitude: number(centre.longitude, "centre.longitude", -180, 180),
    };
  }
  return index;
}

export function parseRentIndex(value: unknown): { ok: true; index: RentIndex } | { ok: false; error: string } {
  try {
    return { ok: true, index: read(value) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Calculation
// ---------------------------------------------------------------------------------------------------------------

export type RentHome = { livingAreaM2: number | null; yearBuilt: number | null; propertyType: PropertyType };

export type RentPercentage = { group: string; groupLabel: string; key: string; label: string; percent: number };

export type RentCalculation =
  | {
      value: number;
      /** For the whole living area, to whole euros. */
      monthlyEur: number;
      baseEurPerM2: number;
      percentages: RentPercentage[];
      totalPercent: number;
      spread: { lowEurPerM2: number; highEurPerM2: number; lowPercent: number; highPercent: number } | null;
      /** Groups with nothing chosen, counted as 0. */
      assumed: { key: string; label: string }[];
      /** Stored option keys that were not applied. */
      ignored: string[];
      expired: boolean;
    }
  | { value: null; reason: string; ignored: string[]; expired: boolean };

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** The calendar day in Germany, which is what `validFrom` and `validUntil` mean. */
export function dayOf(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function inYears(year: number, { yearFrom, yearTo }: { yearFrom?: number; yearTo?: number }): boolean {
  return year >= (yearFrom ?? -Infinity) && year <= (yearTo ?? Infinity);
}

export function rentFromIndex(index: RentIndex, home: RentHome, chosen: readonly string[], today = dayOf(new Date())): RentCalculation {
  const expired = index.validUntil < today;
  const known = new Set(index.groups.flatMap((group) => group.options.map((option) => option.key)));
  const unknown = chosen.filter((key) => !known.has(key));
  const none = (reason: string): RentCalculation => ({ value: null, reason, ignored: unknown, expired });

  const { livingAreaM2: area, yearBuilt, propertyType } = home;
  // The index rents by the size of one flat, and a `multi` states the whole building's.
  if (propertyType === "multi") return none("The living area of a multi-family house is the whole building's, not one home's.");
  if (area == null) return none("The living area is missing.");
  const { min, max } = index.area;
  if (area < min || area > max) return none(`The living area of ${area} m² is outside the ${min} to ${max} m² the index covers.`);
  const rows = index.base.filter((row) => row.areaFrom <= area && (area < row.areaTo || (area === max && row.areaTo === max)));
  const byYear = rows.some((row) => row.yearFrom !== undefined || row.yearTo !== undefined);
  if (byYear && yearBuilt == null) return none("The year built is missing, and the base rent depends on it.");
  const row = rows.find((entry) => yearBuilt == null || inYears(yearBuilt, entry));
  if (!row) return none(`The index has no base rent for a home built in ${yearBuilt}.`);

  const percentages: RentPercentage[] = [];
  const assumed: { key: string; label: string }[] = [];
  const ignored = [...unknown];
  for (const group of index.groups) {
    const picked = group.options.filter((option) => !isAutomatic(option) && chosen.includes(option.key));
    const matched = group.options.filter((option) => {
      if (!isAutomatic(option)) return false;
      if (option.propertyTypes && !option.propertyTypes.includes(propertyType)) return false;
      if (option.yearFrom === undefined && option.yearTo === undefined) return true;
      return yearBuilt != null && inYears(yearBuilt, option);
    });
    // An automatic option cannot be chosen by hand: the listing decides it.
    ignored.push(...group.options.filter((option) => isAutomatic(option) && chosen.includes(option.key) && !matched.includes(option)).map((option) => option.key));
    let applied: RentIndexOption[] = [...matched, ...picked];
    if (group.choose === "one") {
      // Two choices contradict each other. The owner's one choice goes before the listing's.
      if (picked.length > 1) ignored.push(...picked.map((option) => option.key));
      applied = picked.length === 1 ? picked : matched.slice(0, 1);
    }
    const yearUnknown =
      yearBuilt == null &&
      group.options.some(
        (option) => (option.yearFrom !== undefined || option.yearTo !== undefined) && (option.propertyTypes?.includes(propertyType) ?? true),
      );
    if (!applied.length || (yearUnknown && !(group.choose === "one" && picked.length === 1))) assumed.push({ key: group.key, label: group.label });
    for (const option of applied) {
      percentages.push({ group: group.key, groupLabel: group.label, key: option.key, label: option.label, percent: option.percent });
    }
  }

  const totalPercent = percentages.reduce((sum, entry) => sum + entry.percent, 0);
  // Added up first, never multiplied one after another.
  const rent = row.eurPerM2 * (1 + totalPercent / 100);
  if (rent <= 0) return none("The percentages take away the whole base rent.");
  const { spread } = index;
  return {
    value: cents(rent),
    monthlyEur: Math.round(cents(rent) * area),
    baseEurPerM2: row.eurPerM2,
    percentages,
    totalPercent: cents(totalPercent),
    spread: spread
      ? { ...spread, lowEurPerM2: cents(rent * (1 + spread.lowPercent / 100)), highEurPerM2: cents(rent * (1 + spread.highPercent / 100)) }
      : null,
    assumed,
    ignored,
    expired,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Which index applies
// ---------------------------------------------------------------------------------------------------------------

export type RentIndexPlace = { city: string; state: StateId | null; postalCode: string | null };

/** The municipality of the index that is the listing's town. The default state is a guess and does not count. */
function municipalityOf(index: RentIndex, place: RentIndexPlace): string | null {
  const state = place.state ?? stateFromPostalCode(place.postalCode);
  const city = fold(place.city);
  if (!city || state !== index.state) return null;
  return index.municipalities.find((name) => fold(name) === city) ?? null;
}

/**
 * The listing town's own index: the one valid today, else the one that expired last. Of several valid ones the
 * newest. One that is not valid yet is never taken on its own.
 */
export function ownRentIndex(indexes: readonly RentIndex[], place: RentIndexPlace, today: string): RentIndex | null {
  const started = indexes.filter((index) => index.validFrom <= today && municipalityOf(index, place) != null);
  const valid = started.filter((index) => index.validUntil >= today);
  const byDate = (key: "validFrom" | "validUntil") => (a: RentIndex, b: RentIndex) => b[key].localeCompare(a[key]) || a.id.localeCompare(b.id);
  return (valid.length ? [...valid].sort(byDate("validFrom")) : [...started].sort(byDate("validUntil")))[0] ?? null;
}

/** Why a choice cannot be stored, or null. A town with its own index takes no other one. */
export function checkRentIndexChoice(
  indexes: readonly RentIndex[],
  place: RentIndexPlace,
  choice: RentIndexChoice,
  today = dayOf(new Date()),
): string | null {
  const index = indexes.find((item) => item.id === choice.id);
  if (!index) return `There is no rent index "${choice.id}".`;
  const own = ownRentIndex(indexes, place, today);
  if (own && own.id !== index.id) return `This town has its own rent index, "${own.id}". Choose its options.`;
  const options = index.groups.flatMap((group) => group.options);
  const unknown = choice.options.find((key) => !options.some((option) => option.key === key));
  if (unknown !== undefined) return `Rent index "${index.id}" has no option "${unknown}".`;
  for (const group of index.groups) {
    const picked = group.options.filter((option) => choice.options.includes(option.key));
    if (picked.some(isAutomatic)) return `Option "${picked.find(isAutomatic)!.key}" is chosen from the listing, not by hand.`;
    if (group.choose === "one" && picked.length > 1) return `Choose only one option of "${group.key}".`;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Is borrowing fair?
// ---------------------------------------------------------------------------------------------------------------

export type RentLevel = { herePerM2: number; therePerM2: number; differencePercent: number; warning: boolean };

/** The census rents around both places. Null when they cannot be compared. It only warns and never scales a rent. */
export function rentLevelBetween(table: CensusRentTable | null, here: Point | null, there: Point | null): RentLevel | null {
  if (!table || !here || !there) return null;
  const mine = areaRent(table, here);
  const theirs = areaRent(table, there);
  if (!mine || !theirs || mine.flats < MIN_FLATS || theirs.flats < MIN_FLATS) return null;
  const differencePercent = Math.round((mine.eurPerM2 / theirs.eurPerM2 - 1) * 100);
  return {
    herePerM2: cents(mine.eurPerM2),
    therePerM2: cents(theirs.eurPerM2),
    differencePercent,
    warning: Math.abs(differencePercent) >= WARN_FROM_PERCENT,
  };
}

export type RentIndexEstimate = {
  id: string;
  name: string;
  /** The listing's town when the index covers it, else the first town it names. */
  city: string;
  source: string;
  validFrom: string;
  validUntil: string;
  borrowed: boolean;
  /** Only for a borrowed index, and null when the two places were not compared. */
  rentLevel: RentLevel | null;
} & RentCalculation;

export type RentIndexContext = {
  indexes: readonly RentIndex[];
  place: RentIndexPlace;
  home: RentHome;
  choice: RentIndexChoice | null;
  point: Point | null;
  censusTable: CensusRentTable | null;
  now: Date;
};

/** Null when no index applies: the town has none of its own and the owner picked none that is still stored. */
export function rentIndexEstimate({ indexes, place, home, choice, point, censusTable, now }: RentIndexContext): RentIndexEstimate | null {
  const today = dayOf(now);
  const index = ownRentIndex(indexes, place, today) ?? indexes.find((item) => item.id === choice?.id) ?? null;
  if (!index) return null;
  const covered = municipalityOf(index, place);
  return {
    id: index.id,
    name: index.name,
    city: covered ?? index.municipalities[0],
    source: index.source,
    validFrom: index.validFrom,
    validUntil: index.validUntil,
    borrowed: covered == null,
    rentLevel: covered == null ? rentLevelBetween(censusTable, point, index.centre ?? null) : null,
    // Keys chosen for another index still apply where this one has them; the rest is reported.
    ...rentFromIndex(index, home, choice?.options ?? [], today),
  };
}

export type LocalRentRange = { lowEurPerM2: number; highEurPerM2: number };

/**
 * The range a rental's page shows. Null for a borrowed index (not local), an expired one (not current), one
 * without a `spread` and a calculation with no value.
 */
export function localRentRange(estimate: RentIndexEstimate | null): LocalRentRange | null {
  if (!estimate || estimate.borrowed || estimate.expired || estimate.value == null || !estimate.spread) return null;
  const { lowEurPerM2, highEurPerM2 } = estimate.spread;
  return { lowEurPerM2, highEurPerM2 };
}
