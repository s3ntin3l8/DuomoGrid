import { roundEuro } from "../reference.js";
import {
  FACTOR_LAND_EUR_PER_M2,
  FACTOR_PRELIMINARY_EUR,
  MARKET_FACTORS,
  MODERNISATION_TABLE,
  NHK_2010,
  TOTAL_LIFE_YEARS,
  type Attic,
  type HouseKind,
  type Storeys,
} from "./tables.js";
import { roundToThousand } from "./round.js";

export type { Attic, HouseKind, Storeys } from "./tables.js";

export type CostInput = {
  landEurPerM2?: number | null;
  plotAreaM2?: number | null;
  /** Co-ownership share (Miteigentumsanteil) from 0 to 1; 1 when not given. */
  ownershipShare?: number | null;
  /** Outer dimensions of all levels (BGF). */
  grossFloorAreaM2?: number | null;
  kind?: HouseKind | null;
  /** Full storeys above ground. */
  storeys?: Storeys | null;
  cellar?: boolean | null;
  attic?: Attic | null;
  /** Standard level 1 to 5, decimals allowed. */
  level?: number | null;
  /** Construction price index, 2010 = 100. */
  constructionCostIndex?: number | null;
  /** Years since construction; negative (a future building year) counts as 0. */
  age?: number | null;
  modernisationPoints?: number | null;
  outdoorWorksEur?: number | null;
  /** The owner's local market factor (Sachwertfaktor). */
  marketFactor?: number | null;
};

export type CostSteps = {
  landEur: number;
  /** EUR per m² of gross floor area at 2010 prices. */
  costFigureEurPerM2: number;
  newBuildCostEur: number;
  remainingLifeYears: number;
  ageFactor: number;
  buildingEur: number;
  outdoorWorksEur: number;
  outdoorWorksGiven: boolean;
  preliminaryEur: number;
  marketFactor: number;
  marketFactorSource: "owner" | "taxTable";
  value: number;
};

export type CostResult = CostSteps | { value: null; missing: (keyof CostInput)[] };

/** Linear between the points, the nearest edge outside them. `xs` is ascending. */
function interpolate(xs: readonly number[], ys: readonly number[], x: number): number {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) {
      return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
    }
  }
  return ys[ys.length - 1];
}

export function landValue({
  landEurPerM2,
  plotAreaM2,
  ownershipShare,
}: {
  landEurPerM2: number;
  plotAreaM2: number;
  ownershipShare?: number | null;
}): number {
  return landEurPerM2 * plotAreaM2 * (ownershipShare ?? 1);
}

type ModernisationRow = (typeof MODERNISATION_TABLE)[number];

function lifeOf(row: ModernisationRow, age: number): number {
  // The formula is a parabola that rises again past the total life, which would make a very old
  // house nearly new, so an older building counts as exactly as old as the total life.
  const years = Math.min(Math.max(age, 0), TOTAL_LIFE_YEARS);
  const life =
    years / TOTAL_LIFE_YEARS < row.from
      ? TOTAL_LIFE_YEARS - years
      : (row.a * years ** 2) / TOTAL_LIFE_YEARS - row.b * years + row.c * TOTAL_LIFE_YEARS;
  return Math.min(Math.max(life, 0), TOTAL_LIFE_YEARS);
}

/** False when the points change the remaining life by less than 0.1 year at this age, as for a new building. */
export function pointsMatter(age: number): boolean {
  const lives = MODERNISATION_TABLE.map((row) => lifeOf(row, age));
  return Math.max(...lives) - Math.min(...lives) >= 0.1;
}

/**
 * Remaining life in years (ImmoWertV Anlage 2), or null for points that are not 0 to 20. Without
 * points (null) it is null too, unless they do not matter at this age.
 */
export function remainingLife({
  age,
  modernisationPoints,
}: {
  age: number;
  modernisationPoints: number | null;
}): number | null {
  if (!Number.isFinite(age)) return null;
  // Where the points do not matter, every row says the same, so the one for no points stands in.
  const points = modernisationPoints ?? (pointsMatter(age) ? null : 0);
  const row = points != null && Number.isInteger(points) ? MODERNISATION_TABLE[points] : undefined;
  return row ? lifeOf(row, age) : null;
}

/** Fallback factor of BewG Anlage 25, interpolated over the land value and the preliminary value. */
function taxMarketFactor(preliminaryEur: number, landEurPerM2: number): number {
  const byRow = MARKET_FACTORS.map((row) => interpolate(FACTOR_LAND_EUR_PER_M2, row, landEurPerM2));
  return interpolate(FACTOR_PRELIMINARY_EUR, byRow, preliminaryEur);
}

const KINDS: readonly HouseKind[] = ["detached", "end", "middle"];
const STOREYS: readonly Storeys[] = [1, 2];
const ATTICS: readonly Attic[] = ["converted", "unconverted", "flat"];

/** The value when it is one of the allowed ones; input from JSON may be outside the type. */
const oneOf = <T>(allowed: readonly T[], x: T | null | undefined): T | null =>
  x != null && allowed.includes(x) ? x : null;

const positive = (x: number | null | undefined): number | null =>
  x != null && Number.isFinite(x) && x > 0 ? x : null;

/**
 * Cost value (Sachwert) of a house, ImmoWertV §§ 35 to 39. An input that is absent or out of range
 * is named in `missing`; nothing is assumed for it.
 */
export function costValue(input: CostInput): CostResult {
  const { cellar, level, age, modernisationPoints } = input;
  const kind = oneOf(KINDS, input.kind);
  const storeys = oneOf(STOREYS, input.storeys);
  const attic = oneOf(ATTICS, input.attic);
  const landEurPerM2 = positive(input.landEurPerM2);
  const plotAreaM2 = positive(input.plotAreaM2);
  const share = input.ownershipShare ?? 1;
  const area = positive(input.grossFloorAreaM2);
  const index = positive(input.constructionCostIndex);
  const validLevel = level != null && level >= 1 && level <= 5 ? level : null;
  const validAge = age != null && Number.isFinite(age) ? age : null;
  // Absent points are asked for only at a known age where they change something: an unknown age may
  // turn out not to need them. Points that were given and are unusable are always named.
  const pointsUsable =
    modernisationPoints == null
      ? validAge == null || !pointsMatter(validAge)
      : MODERNISATION_TABLE[modernisationPoints] !== undefined;
  const ownFactor = positive(input.marketFactor);

  const required: [keyof CostInput, unknown][] = [
    ["landEurPerM2", landEurPerM2],
    ["plotAreaM2", plotAreaM2],
    ["ownershipShare", share >= 0 && share <= 1 ? share : null],
    ["grossFloorAreaM2", area],
    ["kind", kind],
    ["storeys", storeys],
    ["cellar", cellar],
    ["attic", attic],
    ["level", validLevel],
    ["constructionCostIndex", index],
    ["age", validAge],
    ["modernisationPoints", pointsUsable ? true : null],
    // Optional, but a factor that was given and is unusable must not fall back to the tax table.
    ["marketFactor", input.marketFactor == null ? "taxTable" : ownFactor],
  ];
  const missing = required.filter(([, value]) => value == null).map(([name]) => name);
  // The null checks repeat what `missing` already holds; they narrow the types.
  if (
    missing.length > 0 ||
    landEurPerM2 == null ||
    plotAreaM2 == null ||
    area == null ||
    !kind ||
    !storeys ||
    cellar == null ||
    !attic ||
    validLevel == null ||
    index == null ||
    validAge == null
  ) {
    return { value: null, missing };
  }

  const life = remainingLife({ age: validAge, modernisationPoints: modernisationPoints ?? null });
  if (life == null) return { value: null, missing: ["modernisationPoints"] };

  const land = landValue({ landEurPerM2, plotAreaM2, ownershipShare: share });
  const costFigure = interpolate(
    [1, 2, 3, 4, 5],
    NHK_2010[cellar ? "cellar" : "noCellar"][storeys][attic][kind],
    validLevel,
  );
  const newBuildCost = (area * costFigure * index) / 100;
  // ImmoWertV § 38: age reduction is linear in the remaining life.
  const ageFactor = life / TOTAL_LIFE_YEARS;
  const building = newBuildCost * ageFactor;
  const outdoor = input.outdoorWorksEur;
  const outdoorWorksGiven = outdoor != null && Number.isFinite(outdoor) && outdoor >= 0;
  const outdoorWorks = outdoorWorksGiven ? outdoor : 0;
  const preliminary = building + land + outdoorWorks;
  const factor = ownFactor ?? taxMarketFactor(preliminary, landEurPerM2);

  return {
    landEur: roundEuro(land),
    costFigureEurPerM2: costFigure,
    newBuildCostEur: roundEuro(newBuildCost),
    remainingLifeYears: life,
    ageFactor,
    buildingEur: roundEuro(building),
    outdoorWorksEur: roundEuro(outdoorWorks),
    outdoorWorksGiven,
    preliminaryEur: roundEuro(preliminary),
    marketFactor: factor,
    marketFactorSource: ownFactor == null ? "taxTable" : "owner",
    value: roundToThousand(preliminary * factor),
  };
}
