/**
 * The pure parts of the desk's Mietspiegel screens: the summary of a file before it is saved, what each group of a
 * listing offers, and the wording about a result. No React, and no arithmetic on rents: the server calculates.
 */
import type { RentIndex, RentIndexEstimate } from "./api";
import type { Message, MessageKey } from "./i18n";

export type RentIndexGroup = RentIndex["groups"][number];
export type RentIndexOption = RentIndexGroup["options"][number];

export type RentIndexSummary = {
  id: string;
  name: string;
  municipalities: string[];
  validFrom: string;
  validUntil: string;
  rows: number;
  lowest: number;
  highest: number;
  groups: { label: string; choose: "one" | "any"; options: { label: string; percent: number }[] }[];
};

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const text = (value: unknown): value is string => typeof value === "string" && value !== "";
const figure = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/**
 * What a file says, before the server has seen it. Null when it cannot be read as an index. Everything asked for here
 * the server asks for too, so a file without a summary is one it refuses, with its own message.
 */
export function summarizeRentIndex(value: unknown): RentIndexSummary | null {
  const index = record(value);
  if (!index) return null;
  const { id, name, municipalities, validFrom, validUntil, base, groups } = index;
  if (!text(id) || !text(name) || !text(validFrom) || !text(validUntil)) return null;
  if (!Array.isArray(municipalities) || !municipalities.every(text) || !Array.isArray(base) || !base.length || !Array.isArray(groups)) return null;
  const rents = base.map((row) => record(row)?.eurPerM2);
  if (!rents.every(figure)) return null;
  const read: RentIndexSummary["groups"] = [];
  for (const entry of groups) {
    const group = record(entry);
    if (!group || !text(group.label) || (group.choose !== "one" && group.choose !== "any") || !Array.isArray(group.options)) return null;
    const options: { label: string; percent: number }[] = [];
    for (const item of group.options) {
      const option = record(item);
      if (!option || !text(option.label) || !figure(option.percent)) return null;
      options.push({ label: option.label, percent: option.percent });
    }
    read.push({ label: group.label, choose: group.choose, options });
  }
  return {
    id,
    name,
    municipalities,
    validFrom,
    validUntil,
    rows: rents.length,
    lowest: Math.min(...rents),
    highest: Math.max(...rents),
    groups: read,
  };
}

/** Decided by the listing (year, house), so it cannot be chosen by hand. */
export function isAutomatic(option: RentIndexOption): boolean {
  return option.yearFrom !== undefined || option.yearTo !== undefined || option.propertyTypes !== undefined;
}

/**
 * The stored keys the owner may send again. The server refuses a key the index lacks or the listing decides, and two
 * keys of a "one" group (a newer or borrowed index can bring them together), which it counts as none.
 */
export function chosenOptions(index: RentIndex, stored: readonly string[]): string[] {
  return index.groups.flatMap((group) => {
    const picked = group.options.filter((option) => !isAutomatic(option) && stored.includes(option.key)).map((option) => option.key);
    return group.choose === "one" && picked.length > 1 ? [] : picked;
  });
}

/** The choice after one group changed: `keys` replace whatever that group had. */
export function withGroupChoice(group: RentIndexGroup, chosen: readonly string[], keys: readonly string[]): string[] {
  const own = new Set(group.options.map((option) => option.key));
  return [...chosen.filter((key) => !own.has(key)), ...keys];
}

export type Reason = { kind: "year"; year: number } | { kind: "type"; propertyType: string };

/** The options of a group the server applied from the listing, each with what in the listing decided it. */
export function filledIn(
  group: RentIndexGroup,
  estimate: RentIndexEstimate,
  home: { yearBuilt: number | null; propertyType: string },
): { option: RentIndexOption; reasons: Reason[] }[] {
  if (estimate.value === null) return [];
  const applied = new Set(estimate.percentages.map((entry) => entry.key));
  return group.options
    .filter((option) => isAutomatic(option) && applied.has(option.key))
    .map((option) => {
      const reasons: Reason[] = [];
      if ((option.yearFrom !== undefined || option.yearTo !== undefined) && home.yearBuilt != null) reasons.push({ kind: "year", year: home.yearBuilt });
      if (option.propertyTypes) reasons.push({ kind: "type", propertyType: home.propertyType });
      return { option, reasons };
    });
}

/** What to say about a group the server counted as 0, or in part. Null for a group it did not. */
export function assumedWording(
  group: RentIndexGroup,
  estimate: RentIndexEstimate,
  home: { yearBuilt: number | null; propertyType: string },
): MessageKey | null {
  if (estimate.value === null || !estimate.assumed.some((entry) => entry.key === group.key)) return null;
  const yearUnknown =
    home.yearBuilt == null &&
    group.options.some(
      (option) => (option.yearFrom !== undefined || option.yearTo !== undefined) && (option.propertyTypes?.includes(home.propertyType) ?? true),
    );
  if (yearUnknown) return estimate.percentages.some((entry) => entry.group === group.key) ? "rentIndex.assumed.yearPartly" : "rentIndex.assumed.year";
  return group.options.every(isAutomatic) ? "rentIndex.assumed.none" : "rentIndex.assumed.notChosen";
}

/** Why the home is outside the areas the index covers, or null. */
export function outOfRange(index: RentIndex, livingAreaM2: number | null): "tooSmall" | "tooLarge" | null {
  if (livingAreaM2 == null) return null;
  if (livingAreaM2 < index.area.min) return "tooSmall";
  return livingAreaM2 > index.area.max ? "tooLarge" : null;
}

/** An index past its validity is still calculated, and said to be out of date. */
export function expiredWording(estimate: Pick<RentIndexEstimate, "expired">): MessageKey | null {
  return estimate.expired ? "rentIndex.expired" : null;
}

/** A borrowed index only: whether rents here and there were alike. Null for the town's own. */
export function rentLevelWording(estimate: Pick<RentIndexEstimate, "borrowed" | "rentLevel" | "city">): Message | null {
  const { borrowed, rentLevel, city } = estimate;
  if (!borrowed) return null;
  if (!rentLevel) return { key: "rentIndex.level.unknown" };
  if (!rentLevel.warning) return { key: "rentIndex.level.similar" };
  return {
    key: rentLevel.differencePercent < 0 ? "rentIndex.level.lower" : "rentIndex.level.higher",
    params: { percent: Math.abs(rentLevel.differencePercent), city },
  };
}
