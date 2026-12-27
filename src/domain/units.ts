/**
 * The units of a bought multi-family house. The language model proposes them from the seller's text, the user corrects
 * them. `listings.units_json` holds `{ edited, units }`: `edited` says the user has added, changed or removed a unit,
 * and from then on no extraction writes the list. The origins alone could not say so after a removal.
 */

export type Unit = {
  label: string;
  areaM2: number | null;
  /** Monthly cold rent. Null on a vacant unit, and on a let unit when it is not stated. Never 0. */
  coldRentEur: number | null;
  vacant: boolean;
  origin: "text" | "user";
};

export type UnitList = { edited: boolean; units: Unit[] };

export const MAX_UNITS = 100;
export const MAX_UNIT_LABEL = 60;
const MAX_UNIT_AREA_M2 = 100_000;
const MAX_UNIT_RENT_EUR = 100_000;

/** Units are asked for, kept in use and editable only here. Rentals and every other type are left alone. */
export function hasUnits(row: { offer: string; propertyType: string }): boolean {
  return row.offer === "buy" && row.propertyType === "multi";
}

export function parseUnitList(stored: string | null): UnitList {
  if (!stored) return { edited: false, units: [] };
  try {
    const parsed = JSON.parse(stored) as { edited?: unknown; units?: unknown };
    if (Array.isArray(parsed?.units)) return { edited: parsed.edited === true, units: parsed.units as Unit[] };
  } catch {
    /* an unreadable column reads as no units */
  }
  return { edited: false, units: [] };
}

/**
 * The cold rent the units add up to, a vacant one adding nothing. Null, so the listing's own figure stays, without a
 * unit or with a let unit whose rent is not stated. 0 means every unit is vacant.
 */
export function unitRentSum(units: readonly Unit[]): number | null {
  if (units.length === 0 || units.some((unit) => !unit.vacant && unit.coldRentEur == null)) return null;
  const sum = units.reduce((total, unit) => total + (unit.vacant ? 0 : (unit.coldRentEur as number)), 0);
  return Math.round(sum * 100) / 100;
}

/** The model's list, unchecked. Anything it did not state properly is null. Undefined when it sent no list. */
export function sanitizeExtractedUnits(raw: unknown): Unit[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const amount = (value: unknown, max: number) => (typeof value === "number" && value > 0 && value <= max ? value : null);
  const units: Unit[] = [];
  for (const entry of raw) {
    if (units.length >= MAX_UNITS) break;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const vacant = item.vacant === true;
    const unit: Unit = {
      label: typeof item.label === "string" ? item.label.trim().slice(0, MAX_UNIT_LABEL) : "",
      areaM2: amount(item.areaM2, MAX_UNIT_AREA_M2),
      coldRentEur: vacant ? null : amount(item.coldRentEur, MAX_UNIT_RENT_EUR),
      vacant,
      origin: "text",
    };
    if (unit.label || unit.areaM2 != null || unit.coldRentEur != null || vacant) units.push(unit);
  }
  return units;
}

/** The column after an extraction, or null when it must not be written: the model sent no list, or the user's stands. */
export function extractedUnitsColumn(stored: string | null, extracted: Unit[] | undefined): string | null {
  if (!extracted || parseUnitList(stored).edited) return null;
  return JSON.stringify({ edited: false, units: extracted } satisfies UnitList);
}

function readUnit(entry: unknown): Omit<Unit, "origin"> | string {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return "A unit must be an object.";
  const item = entry as Record<string, unknown>;
  if (typeof item.label !== "string") return "A unit needs a label.";
  const label = item.label.trim();
  if (label.length > MAX_UNIT_LABEL) return `A unit label has at most ${MAX_UNIT_LABEL} characters.`;
  if (typeof item.vacant !== "boolean") return "A unit needs vacant: true or false.";
  const amount = (value: unknown, max: number) =>
    value == null ? null : typeof value === "number" && value > 0 && value <= max ? value : undefined;
  const areaM2 = amount(item.areaM2, MAX_UNIT_AREA_M2);
  if (areaM2 === undefined) return "A unit's area must be a positive number, or null.";
  const coldRentEur = amount(item.coldRentEur, MAX_UNIT_RENT_EUR);
  if (coldRentEur === undefined) return "A unit's cold rent must be a positive number, or null.";
  if (item.vacant && coldRentEur != null) return "A vacant unit has no cold rent.";
  return { label, areaM2, coldRentEur, vacant: item.vacant };
}

const sameUnit = (a: Omit<Unit, "origin">, b: Omit<Unit, "origin">) =>
  a.label === b.label && a.areaM2 === b.areaM2 && a.coldRentEur === b.coldRentEur && a.vacant === b.vacant;

/**
 * PATCH sends the whole list. A unit sent back as it is stored keeps its origin; an added or changed one becomes the
 * user's, whatever origin the body names. Saving the same list again is no change, but an empty list always is one.
 */
export function readUnitsPatch(
  body: Record<string, unknown>,
  row: { offer: string; propertyType: string; unitsJson: string | null },
): { ok: true; changes: { unitsJson?: string } } | { ok: false; error: string } {
  if (!Object.prototype.hasOwnProperty.call(body, "units")) return { ok: true, changes: {} };
  if (!hasUnits(row)) return { ok: false, error: "Only a multi-family house for sale has units." };
  const value = body.units;
  if (!Array.isArray(value) || value.length > MAX_UNITS) return { ok: false, error: `units must be a list of at most ${MAX_UNITS}.` };
  const stored = parseUnitList(row.unitsJson);
  const unmatched = [...stored.units];
  const units: Unit[] = [];
  let changed = value.length === 0;
  for (const entry of value) {
    const unit = readUnit(entry);
    if (typeof unit === "string") return { ok: false, error: unit };
    const at = unmatched.findIndex((old) => sameUnit(old, unit));
    if (at < 0) changed = true;
    units.push({ ...unit, origin: at < 0 ? "user" : unmatched.splice(at, 1)[0].origin });
  }
  const edited = stored.edited || changed || unmatched.length > 0;
  return { ok: true, changes: { unitsJson: JSON.stringify({ edited, units } satisfies UnitList) } };
}
