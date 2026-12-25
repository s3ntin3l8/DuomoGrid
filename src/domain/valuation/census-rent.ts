/**
 * The average net cold rent of existing contracts from the census of 15 May 2022, per 1 km grid cell.
 * The last resort for the income value: it is neither a Mietspiegel nor today's market rent.
 */
import type { PropertyType } from "../types.js";

export type CensusRent = {
  eurPerM2: number;
  /** `class`: homes of this age and size. `all`: every rented flat in the cell. */
  basis: "class" | "all";
  /** Rented flats in the whole cell. */
  flats: number;
  /** How many 100 m cells the class median comes from. Null for `all`. */
  cells: number | null;
};

/** The table's rows by cell, keyed by the whole kilometres of the cell's south-west corner. */
export type CensusRentTable = ReadonlyMap<string, string>;

export type Point = { latitude: number; longitude: number };

export type CensusRentHome = {
  latitude: number;
  longitude: number;
  propertyType: PropertyType;
  yearBuilt: number | null;
  livingAreaM2: number | null;
};

const RADIANS = Math.PI / 180;
/** GRS80. */
const SEMI_MAJOR_M = 6378137;
const FLATTENING = 1 / 298.257222101;
const E2 = FLATTENING * (2 - FLATTENING);
const E = Math.sqrt(E2);

function q(sinLatitude: number): number {
  const es = E * sinLatitude;
  return (1 - E2) * (sinLatitude / (1 - es * es) - Math.log((1 - es) / (1 + es)) / (2 * E));
}

const Q_POLE = q(1);
const ORIGIN_LATITUDE = 52 * RADIANS;
const ORIGIN_LONGITUDE = 10 * RADIANS;
const AUTHALIC_RADIUS = SEMI_MAJOR_M * Math.sqrt(Q_POLE / 2);
const BETA_ORIGIN = Math.asin(q(Math.sin(ORIGIN_LATITUDE)) / Q_POLE);
const D =
  (SEMI_MAJOR_M * Math.cos(ORIGIN_LATITUDE)) /
  Math.sqrt(1 - E2 * Math.sin(ORIGIN_LATITUDE) ** 2) /
  (AUTHALIC_RADIUS * Math.cos(BETA_ORIGIN));

/** EPSG:3035: Lambert azimuthal equal-area on GRS80 (EPSG method 9820). */
export function toLaea(latitude: number, longitude: number): { x: number; y: number } {
  const beta = Math.asin(q(Math.sin(latitude * RADIANS)) / Q_POLE);
  const delta = longitude * RADIANS - ORIGIN_LONGITUDE;
  const b =
    AUTHALIC_RADIUS *
    Math.sqrt(2 / (1 + Math.sin(BETA_ORIGIN) * Math.sin(beta) + Math.cos(BETA_ORIGIN) * Math.cos(beta) * Math.cos(delta)));
  return {
    x: 4321000 + b * D * Math.cos(beta) * Math.sin(delta),
    y: 3210000 + (b / D) * (Math.cos(BETA_ORIGIN) * Math.sin(beta) - Math.sin(BETA_ORIGIN) * Math.cos(beta) * Math.cos(delta)),
  };
}

const cellKey = (x: number, y: number) => `${Math.floor(x / 1000)}:${Math.floor(y / 1000)}`;

/** The table as `scripts/build-census-rents.mjs` writes it. */
export function parseCensusRents(csv: string): CensusRentTable {
  const table = new Map<string, string>();
  for (const line of csv.split("\n").slice(1)) {
    const [x, y] = line.split(";", 2);
    if (y) table.set(cellKey(Number(x), Number(y)), line);
  }
  return table;
}

/** The position of the home's class among the table's four, or null when its year or area is unknown. */
function classOf({ propertyType, yearBuilt, livingAreaM2 }: CensusRentHome): number | null {
  // The living area of a `multi` is the whole building's, which says nothing about the size of a flat.
  if (yearBuilt == null || livingAreaM2 == null || propertyType === "multi") return null;
  return (yearBuilt <= 1990 ? 0 : 2) + (livingAreaM2 <= 65 ? 0 : 1);
}

/** Null without a row for the home's own cell. A neighbouring cell is never used. */
export function censusRent(table: CensusRentTable, home: CensusRentHome): CensusRent | null {
  const { x, y } = toLaea(home.latitude, home.longitude);
  const line = table.get(cellKey(x, y));
  if (!line) return null;
  const columns = line.split(";");
  const flats = Number(columns[3]);
  const own = classOf(home);
  if (own != null) {
    const [rent, cells] = columns.slice(4 + own * 2, 6 + own * 2);
    if (rent) return { eurPerM2: Number(rent), basis: "class", flats, cells: Number(cells) };
  }
  return { eurPerM2: Number(columns[2]), basis: "all", flats, cells: null };
}

/** The rents of the 3 × 3 cells around a point, weighted by their rented flats. Null when none has a row. */
export function areaRent(table: CensusRentTable, { latitude, longitude }: Point): { eurPerM2: number; flats: number } | null {
  const { x, y } = toLaea(latitude, longitude);
  let flats = 0;
  let total = 0;
  for (const east of [-1000, 0, 1000]) {
    for (const north of [-1000, 0, 1000]) {
      const columns = table.get(cellKey(x + east, y + north))?.split(";");
      if (!columns) continue;
      flats += Number(columns[3]);
      total += Number(columns[2]) * Number(columns[3]);
    }
  }
  return flats > 0 ? { eurPerM2: total / flats, flats } : null;
}
