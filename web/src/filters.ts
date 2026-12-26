import type { DeskListing, Place } from "./api";
import { STATUSES } from "./format";
import { shownScore } from "./mapModel";

/** Searching, filtering and sorting the saved listings. Pure, apart from the two `localStorage` functions. */

export const OFFERS = ["all", "buy", "rent"] as const;
export const STATUS_TABS = [...STATUSES, "all"] as const;
export const PROPERTY_TYPES = ["apartment", "house", "land", "multi", "other"] as const;
export const SORTS = ["score", "saved", "updated", "priceUp", "priceDown", "perM2", "area"] as const;
export const BOUNDS = ["price", "living", "plot", "rooms"] as const;

export type OfferFilter = (typeof OFFERS)[number];
export type StatusTab = (typeof STATUS_TABS)[number];
export type PropertyType = (typeof PROPERTY_TYPES)[number];
type FixedSort = (typeof SORTS)[number];
/** By the straight-line distance to one of the household's places. */
export type PlaceSort = `place:${string}`;
export type Sort = FixedSort | PlaceSort;
export type BoundKey = (typeof BOUNDS)[number];
export type Range = { min: number | null; max: number | null };

export type ListFilters = {
  offer: OfferFilter;
  status: StatusTab;
  search: string;
  /** Empty means every type. */
  types: PropertyType[];
  /** Town names as published. Empty means every town. */
  towns: string[];
  price: Range;
  living: Range;
  plot: Range;
  rooms: Range;
  sort: Sort;
};

const open: Range = { min: null, max: null };

export const DEFAULT_FILTERS: ListFilters = {
  offer: "all",
  status: "open",
  search: "",
  types: [],
  towns: [],
  price: open,
  living: open,
  plot: open,
  rooms: open,
  sort: "score",
};

/** Lowercase, umlauts written out and other accents dropped: `Münster` reads `muenster`. */
function expanded(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/** The same with the written-out umlauts taken back to their vowel: `muenster` reads `munster`. */
function collapsed(text: string): string {
  return text.replace(/([aou])e/g, "$1");
}

/** Every word must occur somewhere in the title, the address or the notes, in either spelling of an umlaut. */
function matchesSearch(row: DeskListing, words: string[]): boolean {
  if (words.length === 0) return true;
  const { title, city, district, postalCode, street } = row.listing;
  const hay = expanded([title, city, district, postalCode, street, row.notes].filter(Boolean).join("\n"));
  const short = collapsed(hay);
  return words.every((word) => hay.includes(word) || short.includes(collapsed(word)));
}

/** A town as it is compared, so two spellings of one town are one choice. */
export function townKey(name: string): string {
  return expanded(name).replace(/[^a-z0-9]/g, "");
}

/** The towns to choose from: those of the saved rows, and any already chosen that no row has anymore. */
export function townsOf(rows: DeskListing[], chosen: string[]): string[] {
  const found = new Map<string, string>();
  for (const name of [...rows.map((row) => row.listing.city), ...chosen]) {
    const key = townKey(name ?? "");
    if (key && !found.has(key)) found.set(key, name.trim());
  }
  return [...found.values()].sort((left, right) => left.localeCompare(right, "de"));
}

const BOUNDED: Record<BoundKey, (row: DeskListing) => number | null> = {
  price: (row) => row.listing.priceEur,
  living: (row) => row.listing.livingAreaM2,
  plot: (row) => row.listing.plotAreaM2,
  rooms: (row) => row.listing.rooms,
};

/** The bounds that apply: a purchase price and a monthly rent do not compare, so price needs one of the two chosen. */
function activeBounds(filters: ListFilters): BoundKey[] {
  return BOUNDS.filter(
    (key) => (key !== "price" || filters.offer !== "all") && (filters[key].min != null || filters[key].max != null),
  );
}

/** `"unknown"` when only an unknown value keeps the row out. An unknown value is never read as 0. */
function judge(row: DeskListing, filters: ListFilters, words: string[], towns: Set<string>): "in" | "out" | "unknown" {
  if (filters.offer !== "all" && row.listing.offer !== filters.offer) return "out";
  if (filters.status !== "all" && row.status !== filters.status) return "out";
  if (filters.types.length > 0 && !(filters.types as string[]).includes(row.listing.propertyType)) return "out";
  if (towns.size > 0 && !towns.has(townKey(row.listing.city ?? ""))) return "out";
  if (!matchesSearch(row, words)) return "out";
  let unknown = false;
  for (const key of activeBounds(filters)) {
    const value = BOUNDED[key](row);
    const { min, max } = filters[key];
    if (value == null) unknown = true;
    else if ((min != null && value < min) || (max != null && value > max)) return "out";
  }
  return unknown ? "unknown" : "in";
}

function judged(rows: DeskListing[], filters: ListFilters) {
  const words = expanded(filters.search).split(/\s+/).filter(Boolean);
  const towns = new Set(filters.towns.map(townKey));
  return rows.map((row) => ({ row, verdict: judge(row, filters, words, towns) }));
}

function perM2(row: DeskListing): number | null {
  return row.listing.offer === "buy" ? row.analysis.pricePerLivingM2 : row.analysis.rentPerM2;
}

/** What each order sorts by, and which way. */
type Order = { by: (row: DeskListing) => number | string | null | undefined; down: boolean };

const ORDERS: Record<FixedSort, Order> = {
  score: { by: shownScore, down: true },
  // ISO UTC strings, so their text order is their time order.
  saved: { by: (row) => row.createdAt, down: true },
  updated: { by: (row) => row.updatedAt, down: true },
  priceUp: { by: BOUNDED.price, down: false },
  priceDown: { by: BOUNDED.price, down: true },
  perM2: { by: perM2, down: false },
  area: { by: BOUNDED.living, down: true },
};

const compare = <T extends number | string>(left: T, right: T) => (left < right ? -1 : left > right ? 1 : 0);

export const placeSort = (placeId: string): PlaceSort => `place:${placeId}`;

const isPlaceSort = (value: unknown): value is PlaceSort => typeof value === "string" && /^place:./.test(value);

/** The order in force: the chosen one, or the default while its place is not among `places`. */
export function shownSort(sort: Sort, places: Place[]): Sort {
  return isPlaceSort(sort) && !places.some((place) => placeSort(place.id) === sort) ? DEFAULT_FILTERS.sort : sort;
}

/** Nearest first. */
function toPlace(sort: PlaceSort): Order {
  const placeId = sort.slice("place:".length);
  return { by: (row) => row.placeDistances?.find((item) => item.placeId === placeId)?.meters, down: false };
}

/** Unknown values come last in both directions, and the id settles ties. */
function sorter(sort: Sort) {
  const { by, down } = isPlaceSort(sort) ? toPlace(sort) : ORDERS[sort];
  return (left: DeskListing, right: DeskListing) => {
    const a = by(left);
    const b = by(right);
    if (a == null || b == null) {
      if (a != null) return -1;
      if (b != null) return 1;
      return compare(left.id, right.id);
    }
    return (down ? compare(b, a) : compare(a, b)) || compare(left.id, right.id);
  };
}

/** The rows the filters let through, in the chosen order. */
export function applyFilters(rows: DeskListing[], filters: ListFilters, places: Place[] = []): DeskListing[] {
  return judged(rows, filters)
    .filter((item) => item.verdict === "in")
    .map((item) => item.row)
    .sort(sorter(shownSort(filters.sort, places)));
}

/** How many rows are left out only because a value a bound asks about is unknown. */
export function unknownCount(rows: DeskListing[], filters: ListFilters): number {
  return judged(rows, filters).filter((item) => item.verdict === "unknown").length;
}

/** The filters that narrow the list, search included. The status tab and the order are not counted. */
export function activeCount(filters: ListFilters): number {
  return [
    filters.offer !== "all",
    filters.search.trim() !== "",
    filters.types.length > 0,
    filters.towns.length > 0,
  ].filter(Boolean).length + activeBounds(filters).length;
}

/** Everything `activeCount` counts, put back. The status tab and the order stay. */
export function clearFilters(filters: ListFilters): ListFilters {
  return { ...DEFAULT_FILTERS, status: filters.status, sort: filters.sort };
}

/** Price bounds were typed for one kind of price, so another choice of offer drops them. */
export function withOffer(filters: ListFilters, offer: OfferFilter): ListFilters {
  return offer === filters.offer ? filters : { ...filters, offer, price: open };
}

/** Widens only what keeps `row` out, so that it shows on the map. */
export function revealing(row: DeskListing, filters: ListFilters): ListFilters {
  let next = filters;
  if (next.offer !== "all" && row.listing.offer !== next.offer) next = withOffer(next, "all");
  if (next.status !== "all" && row.status !== next.status) next = { ...next, status: "all" };
  return applyFilters([row], next).length > 0 ? next : clearFilters(next);
}

const KEY = "duomo.filters";

function oneOf<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return list.find((item) => item === value) ?? fallback;
}

function listOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function rangeOf(value: unknown): Range {
  const bag = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const bound = (item: unknown) => (typeof item === "number" && Number.isFinite(item) && item >= 0 ? item : null);
  return { min: bound(bag.min), max: bound(bag.max) };
}

/** Read field by field: anything missing or unknown takes its default. */
export function loadFilters(): ListFilters {
  let stored: unknown = null;
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    // Unreadable or unavailable storage means no filters.
  }
  const bag = (typeof stored === "object" && stored !== null ? stored : {}) as Record<string, unknown>;
  const offer = oneOf(OFFERS, bag.offer, DEFAULT_FILTERS.offer);
  return {
    offer,
    status: oneOf(STATUS_TABS, bag.status, DEFAULT_FILTERS.status),
    search: typeof bag.search === "string" ? bag.search : DEFAULT_FILTERS.search,
    types: PROPERTY_TYPES.filter((type) => listOf(bag.types).includes(type)),
    towns: listOf(bag.towns).filter((town) => townKey(town) !== ""),
    price: offer === "all" ? open : rangeOf(bag.price),
    living: rangeOf(bag.living),
    plot: rangeOf(bag.plot),
    rooms: rangeOf(bag.rooms),
    // A place is kept unchecked: the places are not read yet. `shownSort` checks it.
    sort: isPlaceSort(bag.sort) ? bag.sort : oneOf(SORTS, bag.sort, DEFAULT_FILTERS.sort),
  };
}

export function saveFilters(filters: ListFilters) {
  try {
    localStorage.setItem(KEY, JSON.stringify(filters));
  } catch {
    // Kept for this visit.
  }
}
