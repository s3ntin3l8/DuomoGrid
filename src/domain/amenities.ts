/**
 * Daily needs near a listing, from OpenStreetMap through the Overpass API. The categories are one table; the query
 * and the reading of the answer come from it. Distances are straight lines. Nothing here is a score input.
 */
import { metresBetween, type GeoPoint } from "./distance.js";

export type AmenityCategory = {
  key: string;
  label: string;
  /** An element belongs to the category when it carries any of these tags. */
  tags: readonly (readonly [string, string])[];
  radiusM: number;
};

const NEAR_M = 2000;

export const AMENITY_CATEGORIES: readonly AmenityCategory[] = [
  { key: "supermarket", label: "Supermarket", tags: [["shop", "supermarket"]], radiusM: NEAR_M },
  { key: "bakery", label: "Bakery", tags: [["shop", "bakery"]], radiusM: NEAR_M },
  // OSM does not reliably say which kind of school it is.
  { key: "school", label: "School", tags: [["amenity", "school"]], radiusM: NEAR_M },
  { key: "kindergarten", label: "Kindergarten", tags: [["amenity", "kindergarten"]], radiusM: NEAR_M },
  { key: "pharmacy", label: "Pharmacy", tags: [["amenity", "pharmacy"]], radiusM: NEAR_M },
  { key: "doctor", label: "Doctor", tags: [["amenity", "doctors"]], radiusM: NEAR_M },
  { key: "playground", label: "Playground", tags: [["leisure", "playground"]], radiusM: NEAR_M },
  { key: "stop", label: "Bus or tram stop", tags: [["highway", "bus_stop"], ["railway", "tram_stop"]], radiusM: NEAR_M },
  { key: "station", label: "Railway station", tags: [["railway", "station"], ["railway", "halt"]], radiusM: 10_000 },
];

export type Place = { name: string | null; latitude: number; longitude: number; metres: number };

/** Per category key, the nearest first. An empty list means searched and none found within the radius. */
export type PlacesByCategory = Record<string, Place[]>;

export const PLACES_PER_CATEGORY = 3;
/** Two elements this close can be one place mapped twice. */
const SAME_PLACE_M = 50;

export function overpassQuery(point: GeoPoint, timeoutSeconds: number): string {
  const around = (radiusM: number) => `(around:${radiusM},${point.latitude.toFixed(6)},${point.longitude.toFixed(6)})`;
  const selectors = AMENITY_CATEGORIES.flatMap((category) =>
    category.tags.map(([key, value]) => `nwr["${key}"="${value}"]${around(category.radiusM)};`),
  );
  return `[out:json][timeout:${timeoutSeconds}];(${selectors.join("")});out center;`;
}

type Found = Place & { type: string };

function coordinate(value: unknown, limit: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A node carries its own coordinates; a way or relation carries a centre. */
function readElement(element: unknown, from: GeoPoint): { found: Found; tags: Record<string, unknown> } | null {
  const item = record(element);
  const tags = record(item?.tags);
  if (!item || !tags || typeof item.type !== "string") return null;
  const at = item.type === "node" ? item : record(item.center);
  const latitude = coordinate(at?.lat, 90);
  const longitude = coordinate(at?.lon, 180);
  if (latitude == null || longitude == null) return null;
  const name = typeof tags.name === "string" ? tags.name.trim().slice(0, 200) || null : null;
  const metres = Math.round(metresBetween(from, { latitude, longitude }));
  return { found: { type: item.type, name, latitude, longitude, metres }, tags };
}

/** The same name close by, or a node and an outline of which one has no name. */
function samePlace(kept: Found, other: Found): boolean {
  if (metresBetween(kept, other) > SAME_PLACE_M) return false;
  if (kept.name && other.name) return kept.name === other.name;
  return (kept.type === "node") !== (other.type === "node");
}

function nearest(found: Found[]): Place[] {
  const kept: Found[] = [];
  for (const item of [...found].sort((a, b) => a.metres - b.metres)) {
    const twin = kept.find((other) => samePlace(other, item));
    // The nearer of the two stays, with the name either of them has.
    if (twin) twin.name ??= item.name;
    else kept.push({ ...item });
  }
  return kept.slice(0, PLACES_PER_CATEGORY).map(({ type: _type, ...place }) => place);
}

/** Reads an Overpass answer. A `remark` is how Overpass reports a failed or cut-off query in a 200, so it throws. */
export function readOverpass(body: unknown, from: GeoPoint): PlacesByCategory {
  const answer = record(body);
  if (!answer || !Array.isArray(answer.elements)) throw new Error("Overpass answer without elements.");
  if (answer.remark != null) throw new Error("Overpass reported an error in its answer.");
  const found = new Map<string, Found[]>(AMENITY_CATEGORIES.map((category) => [category.key, []]));
  for (const element of answer.elements) {
    const read = readElement(element, from);
    if (!read) continue;
    for (const category of AMENITY_CATEGORIES) {
      // A large area can reach into the radius while its centre lies outside it.
      if (read.found.metres > category.radiusM) continue;
      if (category.tags.some(([key, value]) => read.tags[key] === value)) found.get(category.key)!.push(read.found);
    }
  }
  return Object.fromEntries([...found].map(([key, items]) => [key, nearest(items)]));
}
