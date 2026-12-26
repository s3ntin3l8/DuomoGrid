import { metresBetween, type GeoPoint } from "./distance.js";
import { exactPoint } from "./ingest.js";

export const PLACES_MAX = 8;
/** The longest name a place may have, counted in characters rather than UTF-16 units. */
const NAME_MAX = 40;
const ID_MAX = 64;

/** A place that matters to the household, such as where one of them works. It never reaches the score. */
export type Place = GeoPoint & { id: string; name: string };

export type PlaceDistance = { placeId: string; meters: number };

function fieldsOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function nameOf(value: unknown): string | null {
  const name = typeof value === "string" ? value.normalize("NFC").trim() : "";
  const length = [...name].length;
  return length >= 1 && length <= NAME_MAX ? name : null;
}

function idOf(value: unknown): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= ID_MAX ? value : null;
}

/** The stored list, read back field by field. An entry that is not a place is dropped. */
export function normalizePlaces(value: unknown): Place[] {
  if (!Array.isArray(value)) return [];
  const places: Place[] = [];
  for (const entry of value) {
    const fields = fieldsOf(entry);
    const id = idOf(fields.id);
    const name = nameOf(fields.name);
    const point = exactPoint(fields.latitude, fields.longitude);
    if (!id || !name || !point || places.some((place) => place.id === id)) continue;
    places.push({ id, name, ...point });
    if (places.length === PLACES_MAX) break;
  }
  return places;
}

/** A list as a client sends it: all of it or nothing. An entry without an id is new and gets one from `newId`. */
export function parsePlaces(value: unknown, newId: () => string): { places: Place[] } | { error: string } {
  if (!Array.isArray(value)) return { error: "places: expected a list." };
  if (value.length > PLACES_MAX) return { error: `places: expected at most ${PLACES_MAX} entries.` };
  const places: Place[] = [];
  for (const entry of value) {
    const fields = fieldsOf(entry);
    const id = fields.id === undefined ? newId() : idOf(fields.id);
    if (!id || places.some((place) => place.id === id)) return { error: "id: expected a unique text, or none." };
    const name = nameOf(fields.name);
    if (!name) return { error: `name: expected 1 to ${NAME_MAX} characters.` };
    const point = exactPoint(fields.latitude, fields.longitude);
    if (!point) return { error: "latitude, longitude: expected a point." };
    places.push({ id, name, ...point });
  }
  return { places };
}

/** Straight-line distances from a listing's point, in whole metres. `null` without a point, never 0. */
export function placeDistances(point: GeoPoint | null, places: readonly Place[]): PlaceDistance[] | null {
  if (!point) return null;
  return places.map((place) => ({ placeId: place.id, meters: Math.round(metresBetween(point, place)) }));
}
