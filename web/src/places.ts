import { createContext } from "react";
import type { DeskListing, Place } from "./api";
import { num } from "./format";
import { t } from "./i18n";

/** How many places the server keeps. */
export const PLACES_MAX = 8;

/** The household's places, for every screen that names or draws them. */
export const DeskPlaces = createContext<Place[]>([]);

function distance(metres: number): string {
  if (metres < 1000) return `${num(metres)} m`;
  const km = metres / 1000;
  return `${num(km, km < 10 && metres % 1000 !== 0 ? 1 : 0)} km`;
}

/** "about 12 km (straight line)" after a name, or nothing for a place this row has no figure for. */
export function distanceText(row: DeskListing, placeId: string): string | null {
  const found = row.placeDistances?.find((item) => item.placeId === placeId);
  if (!found) return null;
  const key = row.listing.locationPrecision === "approximate" ? "places.distanceApprox" : "places.distance";
  return t(key, { distance: distance(found.meters) });
}
