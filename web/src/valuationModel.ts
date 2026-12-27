/**
 * The pure parts of the estimated value: what the helpers of the form work out, how typed figures are read, and how the
 * asking price reads against the estimate. No React here.
 */
import type { Valuation, ValuationInputs, ValuationMethod } from "./api";
import { parseNumber } from "./numbers";

/** A co-ownership share as `225/1000` or as a decimal, above 0 and at most 1. Null when empty, undefined when unusable. */
export function parseShare(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const parts = text.split("/");
  if (parts.length > 2) return undefined;
  const [top, bottom] = parts.map((part, index) => parseNumber(part, { whole: index === 1 }));
  if (top == null) return undefined;
  if (parts.length === 2 && !bottom) return undefined;
  const share = parts.length === 2 ? top / bottom! : top;
  return share > 0 && share <= 1 ? share : undefined;
}

export type Level = { length: number | null; width: number | null };

/** Outer length times outer width, summed over the levels. Null until every level is complete. */
export function grossFloorArea(levels: Level[]): number | null {
  if (!levels.length || levels.some((level) => !(level.length! > 0 && level.width! > 0))) return null;
  return Math.round(levels.reduce((sum, level) => sum + level.length! * level.width!, 0) * 100) / 100;
}

/** The nine parts of a building and their official weights (ImmoWertV Anlage 4), 100 in all. */
export const LEVEL_PARTS = [
  { key: "outerWalls", weight: 23 },
  { key: "roof", weight: 15 },
  { key: "windows", weight: 11 },
  { key: "innerWalls", weight: 11 },
  { key: "floors", weight: 11 },
  { key: "floorCoverings", weight: 5 },
  { key: "bathrooms", weight: 9 },
  { key: "heating", weight: 9 },
  { key: "technical", weight: 6 },
] as const;

export type LevelPart = (typeof LEVEL_PARTS)[number]["key"];

/** The weighted standard level (1 to 5) to two decimals. Null until every part has one. */
export function weightedLevel(levels: Partial<Record<LevelPart, number | null>>): number | null {
  let sum = 0;
  let weights = 0;
  for (const { key, weight } of LEVEL_PARTS) {
    const level = levels[key];
    if (level == null) return null;
    sum += level * weight;
    weights += weight;
  }
  return Math.round((sum / weights) * 100) / 100;
}

/** The most points each modernisation can earn (ImmoWertV Anlage 2), 20 in all. */
export const POINT_PARTS = [
  { key: "roof", max: 4 },
  { key: "windows", max: 2 },
  { key: "pipes", max: 2 },
  { key: "heating", max: 2 },
  { key: "insulation", max: 4 },
  { key: "bathrooms", max: 2 },
  { key: "interior", max: 2 },
  { key: "floorPlan", max: 2 },
] as const;

export type PointPart = (typeof POINT_PARTS)[number]["key"];

export function modernisationPoints(points: Partial<Record<PointPart, number>>): number {
  return POINT_PARTS.reduce((sum, { key, max }) => sum + Math.min(Math.max(points[key] ?? 0, 0), max), 0);
}

export type AskingWording = { kind: "within" | "matches" } | { kind: "above" | "below"; percent: number; range: boolean };

/** `percent` is the server's: 0 within a range, otherwise the distance from its nearer end. */
export function askingWording(percent: number, range: boolean): AskingWording {
  if (percent === 0) return { kind: range ? "within" : "matches" };
  return { kind: percent > 0 ? "above" : "below", percent: Math.abs(percent), range };
}

export type Span = { low: number | null; high: number | null };

/** A method's value as a range; a single figure has no width. Null without a value. */
export function rangeOf(estimate: { value: number | null | Span } | null): Span | null {
  const value = estimate?.value;
  if (value == null) return null;
  return typeof value === "number" ? { low: value, high: value } : value;
}

export const METHODS: readonly ValuationMethod[] = ["cost", "comparison", "income"];

/** At least two methods, and the highest figure more than 25 percent above the lowest. */
export function disagrees(valuation: Pick<Valuation, ValuationMethod>): boolean {
  const ranges = METHODS.flatMap((method) => rangeOf(valuation[method]) ?? []);
  const ends = ranges.flatMap(({ low, high }) => [low, high]).filter((end): end is number => end != null);
  return ranges.length > 1 && ends.length > 0 && Math.max(...ends) > Math.min(...ends) * 1.25;
}

export type NumberKey =
  | "landEurPerM2"
  | "ownershipShare"
  | "grossFloorAreaM2"
  | "standardLevel"
  | "modernisationPoints"
  | "outdoorWorksEur"
  | "costMarketFactor"
  | "yieldPercent"
  | "rentEurPerM2"
  | "parkingRentEur"
  | "homes"
  | "comparableEurPerM2";

export type FormKey = NumberKey | "kind" | "storeys" | "cellar" | "attic" | "sourceNote";

/** What was typed or chosen and not yet saved. An empty string clears the figure. */
export type EstimateDraft = Partial<Record<FormKey, string>>;

/** The server's own limits (`src/domain/valuation/inputs.ts`), checked here to answer in the desk's language. */
const RULES: Record<NumberKey, { min: number; max?: number; above?: boolean; whole?: boolean }> = {
  landEurPerM2: { min: 0, above: true },
  ownershipShare: { min: 0, max: 1, above: true },
  grossFloorAreaM2: { min: 0, above: true },
  standardLevel: { min: 1, max: 5 },
  modernisationPoints: { min: 0, max: 20, whole: true },
  outdoorWorksEur: { min: 0 },
  costMarketFactor: { min: 0.1, max: 5 },
  yieldPercent: { min: 0, max: 15, above: true },
  rentEurPerM2: { min: 0, above: true },
  parkingRentEur: { min: 0 },
  homes: { min: 1, whole: true },
  comparableEurPerM2: { min: 0, above: true },
};

const isNumberKey = (key: FormKey): key is NumberKey => key in RULES;

/** The figure a number field holds. Null when empty, undefined when it cannot be saved. */
export function readFigure(key: NumberKey, text: string): number | null | undefined {
  if (key === "ownershipShare") return parseShare(text);
  const rule = RULES[key];
  const value = parseNumber(text, { whole: rule.whole });
  if (value == null) return value;
  const tooLow = rule.above ? value <= rule.min : value < rule.min;
  return tooLow || (rule.max != null && value > rule.max) ? undefined : value;
}

/** The changed fields as the body's `valuation`, and the fields that cannot be read. */
export function valuationPatch(draft: EstimateDraft): { patch: Partial<ValuationInputs>; invalid: NumberKey[] } {
  const patch: Record<string, unknown> = {};
  const invalid: NumberKey[] = [];
  for (const [key, text] of Object.entries(draft) as [FormKey, string][]) {
    if (isNumberKey(key)) {
      const value = readFigure(key, text);
      if (value === undefined) invalid.push(key);
      else patch[key] = value;
    } else if (!text.trim()) patch[key] = null;
    else if (key === "storeys") patch[key] = Number(text);
    else if (key === "cellar") patch[key] = text === "true";
    else patch[key] = text;
  }
  return { patch: patch as Partial<ValuationInputs>, invalid };
}

/** Where the figure that a gap asks for is entered. */
export type Target = { field: FormKey } | { fact: "plotAreaM2" | "livingAreaM2" | "yearBuilt" | "propertyType" } | { index: true };

export type Gap = { need: GapName; target: Target };

export type GapName =
  | FormKey
  | "plotAreaM2"
  | "livingAreaM2"
  | "yearBuilt"
  | "propertyType"
  | "constructionCostIndex";

const FIELD_OF: Record<string, GapName> = {
  level: "standardLevel",
  marketFactor: "costMarketFactor",
  landValueEurPerM2: "landEurPerM2",
  eurPerM2: "comparableEurPerM2",
  age: "yearBuilt",
};

function targetOf(need: GapName): Target {
  if (need === "constructionCostIndex") return { index: true };
  if (need === "plotAreaM2" || need === "livingAreaM2" || need === "yearBuilt" || need === "propertyType") return { fact: need };
  return { field: need };
}

/** What a method without a value lacks, each once, in the server's order. */
export function gaps(missing: string[], inputs: Valuation["inputs"]): Gap[] {
  const needs = new Set<GapName>();
  for (const name of missing) {
    // The land value is named by what it lacks, which the server lists beside it.
    if (name === "landValueEur") continue;
    if (name === "remainingLifeYears") {
      // With an unknown year the points may turn out not to be needed. With a known one, a
      // remaining life is missing only where they matter.
      if (inputs.age.value == null) needs.add("yearBuilt");
      else if (inputs.modernisationPoints.value == null) needs.add("modernisationPoints");
      continue;
    }
    needs.add(FIELD_OF[name] ?? (name as GapName));
  }
  return [...needs].map((need) => ({ need, target: targetOf(need) }));
}
