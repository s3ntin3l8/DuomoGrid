import type { DeskListing } from "./api";
import { scoreBand, type ScoreBand } from "./format";
import { t } from "./i18n";

/**
 * The pin colour follows the server's own verdict bands, so the map agrees with the
 * score ring on the detail view. A rental is never scored, so it gets its own grey; a plot is
 * not scored either and shows a dash, rented or not.
 */
export const BAND_CLASS: Record<ScoreBand, string> = {
  workable: "band-workable",
  "worth a look": "band-look",
  mixed: "band-mixed",
  careful: "band-careful",
};

export const RENT_CLASS = "band-rent";

/** The score the shortlist and its map show. The server gives a plot none, and the desk shows none. */
export function shownScore(row: DeskListing): number | null {
  return row.listing.propertyType === "land" ? null : row.analysis.score;
}

/** What a pin shows: the band it is in and the number on it. */
export type PinLook = { className: string; label: string };

export function pinLook(row: DeskListing): PinLook {
  const band = shownScore(row) == null ? null : scoreBand(row.analysis.verdict);
  if (band) return { className: BAND_CLASS[band], label: String(row.analysis.score) };
  if (row.listing.offer === "rent" && row.listing.propertyType !== "land") return { className: RENT_CLASS, label: t("map.rentPin") };
  return { className: RENT_CLASS, label: "–" };
}

/** The listings the map can draw, and the ones it cannot. A point needs both coordinates, and 0,0 is not a place. */
export function splitByPoint(rows: DeskListing[]): { placed: DeskListing[]; unplaced: DeskListing[] } {
  const placed: DeskListing[] = [];
  const unplaced: DeskListing[] = [];
  for (const row of rows) {
    const { latitude, longitude } = row.listing;
    const point = latitude != null && longitude != null && !(Math.abs(latitude) < 1e-8 && Math.abs(longitude) < 1e-8);
    (point ? placed : unplaced).push(row);
  }
  return { placed, unplaced };
}

/** The town as the server compares it. A deliberate copy of `fold()` in `src/domain/reference.ts`; change them together. */
export function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .replace(/[^a-z0-9]/g, "");
}

export type MapView = { latitude: number; longitude: number; zoom: number };

/** Close enough to pick out streets in a town. */
export const TOWN_ZOOM = 14;
/** A two-digit postal area is a whole district of towns. */
export const AREA_ZOOM = 11;

/**
 * Where the map starts when `row` is placed by hand: the mean of the saved listings in the same town, else of those in
 * the same two-digit postal area. `null` keeps the view as it is. There is no geocoder, and no address leaves the desk.
 */
export function placingView(row: DeskListing, rows: DeskListing[]): MapView | null {
  const others = splitByPoint(rows.filter((other) => other.id !== row.id)).placed;
  const town = fold(row.listing.city ?? "");
  const sameTown = town ? others.filter((other) => fold(other.listing.city ?? "") === town) : [];
  if (sameTown.length > 0) return meanView(sameTown, TOWN_ZOOM);
  const area = postalArea(row);
  const sameArea = area ? others.filter((other) => postalArea(other) === area) : [];
  return sameArea.length > 0 ? meanView(sameArea, AREA_ZOOM) : null;
}

function postalArea(row: DeskListing): string | null {
  return /^\d{2}/.exec(row.listing.postalCode?.trim() ?? "")?.[0] ?? null;
}

function meanView(rows: DeskListing[], zoom: number): MapView {
  const mean = (of: (row: DeskListing) => number) => rows.reduce((sum, row) => sum + of(row), 0) / rows.length;
  return { latitude: mean((row) => row.listing.latitude ?? 0), longitude: mean((row) => row.listing.longitude ?? 0), zoom };
}

/** A point on the screen, with the listing it belongs to. */
export type PinPoint = { id: string; x: number; y: number };

/** How far apart two pins have to sit before they count as separate. A pin is 30 px. */
export const CLUSTER_RADIUS = 34;

/** A spread pin stays within this of its building. Further than this is a neighbouring street. */
export const FAN_CAP = 52;

/**
 * The pins that sit on top of each other. Each group gets its own pin drawn apart from
 * the others, so every score stays readable. A chain counts: if A covers B and B covers
 * C, all three are one group, whatever order they arrive in.
 */
export function clustersOf<T extends PinPoint>(points: T[], radius = CLUSTER_RADIUS): T[][] {
  const parent = points.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root] ?? root;
    return root;
  };
  for (let left = 0; left < points.length; left += 1) {
    for (let right = left + 1; right < points.length; right += 1) {
      const a = points[left];
      const b = points[right];
      if (!a || !b) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > radius) continue;
      parent[find(left)] = find(right);
    }
  }
  const groups = new Map<number, T[]>();
  points.forEach((point, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) ?? []), point]);
  });
  return [...groups.values()];
}

/** A pin is 30 px. Adjacent pins in a fan need at least this much space between centres. */
export const PIN_CLEARANCE = 36;

function ring(count: number, radius: number, turn = 0): { dx: number; dy: number }[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = turn + (2 * Math.PI * index) / count;
    return { dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius };
  });
}

/** How many pins fit on a ring of this radius without covering each other. */
function pinsOnRing(radius: number): number {
  if (radius * 2 < PIN_CLEARANCE) return 1;
  const sine = Math.min(1, PIN_CLEARANCE / (2 * radius));
  return Math.max(1, Math.floor(Math.PI / Math.asin(sine)));
}

function radiusFor(count: number): number {
  if (count <= 1) return 0;
  return PIN_CLEARANCE / 2 / Math.sin(Math.PI / count);
}

/**
 * Where a pin in a group is drawn, relative to that pin. One ring while it fits inside
 * the cap. Past that, one pin stays on the building and any further pins share that
 * point: the room inside the ring is a pin short of another ring, so the multi-pin
 * inner branch does not run at this cap. The caller puts the highest scores on the
 * ring, so the hidden ones are the lowest.
 */
export function spreadOffsets(count: number): { dx: number; dy: number }[] {
  if (count < 2) return [];
  const single = radiusFor(count);
  if (single <= FAN_CAP) return ring(count, single);
  const outerCount = Math.min(count, pinsOnRing(FAN_CAP));
  const outer = ring(outerCount, FAN_CAP);
  const innerRoom = FAN_CAP - PIN_CLEARANCE;
  const innerCount = Math.min(count - outerCount, pinsOnRing(innerRoom));
  const inner = innerCount <= 0 ? [] : innerCount === 1 ? [{ dx: 0, dy: 0 }] : ring(innerCount, radiusFor(innerCount), Math.PI / innerCount);
  const placed = [...outer, ...inner];
  while (placed.length < count) placed.push({ dx: 0, dy: 0 });
  return placed;
}
