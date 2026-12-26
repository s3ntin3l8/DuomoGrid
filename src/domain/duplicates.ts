/**
 * The same home saved twice, on two portals or under a new number. The server only suggests a pair; a person decides.
 * An unknown value never counts as equal.
 */
import { fold } from "./reference.js";

export type DuplicateRow = {
  id: string;
  offer: string;
  propertyType: string;
  city: string;
  postalCode: string | null;
  street: string | null;
  livingAreaM2: number | null;
  plotAreaM2: number | null;
  rooms: number | null;
  yearBuilt: number | null;
  priceEur: number | null;
};

export type DuplicateCandidate = { id: string; reasons: string[] };

const AREA_LIMIT_PERCENT = 2;
const PRICE_LIMIT_PERCENT = 5;

/** How far apart two figures are, in percent of the smaller one. `null` when either is unknown. */
function percentApart(left: number | null, right: number | null): number | null {
  if (left == null || right == null || left <= 0 || right <= 0) return null;
  return (Math.abs(left - right) / Math.min(left, right)) * 100;
}

// The slack only covers floating-point error, so that a figure exactly at its limit is inside it.
const within = (apart: number | null, limit: number): apart is number => apart != null && apart <= limit + 1e-9;

function figure(label: string, apart: number): string {
  if (apart === 0) return `same ${label}`;
  return apart < 1 ? `${label} less than 1 percent apart` : `${label} ${Math.round(apart)} percent apart`;
}

/** A street with a house number, spelled one way. `null` without a number: a bare street name contradicts nothing. */
function address(street: string | null): string | null {
  if (!street || !/\d/.test(street)) return null;
  return fold(street).replace(/strasse/g, "str");
}

/** Why `other` may be the same home as `subject`, or `null` when it is not. */
export function duplicateReasons(subject: DuplicateRow, other: DuplicateRow): string[] | null {
  if (subject.id === other.id || subject.offer !== other.offer || subject.propertyType !== other.propertyType) return null;

  const sameTown = fold(subject.city) !== "" && fold(subject.city) === fold(other.city);
  const samePostalCode = Boolean(subject.postalCode) && subject.postalCode === other.postalCode;
  if (!sameTown && !samePostalCode) return null;

  const land = subject.propertyType === "land";
  const area = land ? percentApart(subject.plotAreaM2, other.plotAreaM2) : percentApart(subject.livingAreaM2, other.livingAreaM2);
  if (!within(area, AREA_LIMIT_PERCENT)) return null;
  const price = percentApart(subject.priceEur, other.priceEur);
  if (!within(price, PRICE_LIMIT_PERCENT)) return null;

  const roomsKnown = subject.rooms != null && other.rooms != null;
  if (roomsKnown && subject.rooms !== other.rooms) return null;
  const yearKnown = subject.yearBuilt != null && other.yearBuilt != null;
  if (yearKnown && subject.yearBuilt !== other.yearBuilt) return null;
  const [here, there] = [address(subject.street), address(other.street)];
  if (here && there && here !== there) return null;

  return [
    sameTown ? "same town" : "same postal code",
    figure(land ? "plot area" : "area", area),
    figure("price", price),
    ...(roomsKnown ? ["same number of rooms"] : []),
    ...(yearKnown ? ["same year built"] : []),
    ...(here && there ? ["same street and house number"] : []),
  ];
}

/** The two ids of a pair in the order they are stored, so that either direction names the same row. */
export function sortedPair(left: string, right: string): [string, string] {
  return left < right ? [left, right] : [right, left];
}

/**
 * The listings to suggest for `subjectId`. A linked listing gets none and is none: its main listing stands for it.
 * A pair dismissed for any member of the two groups is not suggested again.
 */
export function duplicateCandidates(
  subjectId: string,
  rows: readonly (DuplicateRow & { duplicateOf: string | null })[],
  dismissed: readonly { firstId: string; secondId: string }[],
): DuplicateCandidate[] {
  const subject = rows.find((row) => row.id === subjectId);
  if (!subject || subject.duplicateOf != null) return [];
  const group = (main: string) => new Set([main, ...rows.filter((row) => row.duplicateOf === main).map((row) => row.id)]);
  const own = group(subject.id);
  return rows.flatMap((other) => {
    if (other.duplicateOf != null) return [];
    const reasons = duplicateReasons(subject, other);
    if (!reasons) return [];
    const theirs = group(other.id);
    const refused = dismissed.some(
      (pair) => (own.has(pair.firstId) && theirs.has(pair.secondId)) || (own.has(pair.secondId) && theirs.has(pair.firstId)),
    );
    return refused ? [] : [{ id: other.id, reasons }];
  });
}
