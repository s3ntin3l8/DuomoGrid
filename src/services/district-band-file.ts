import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createDistrictBandMatcher, parseDistrictBands, type DistrictRow } from "../domain/district-band.js";

const DISTRICT_BAND_FILE = resolve("reference/ak-oga/immobilienmarktbericht-2025.csv");
const loggedMisses = new Set<string>();
let cachedRows: DistrictRow[] | undefined;
let cachedMatcher: ReturnType<typeof createDistrictBandMatcher> | undefined;

export function loadDistrictBands(filePath = DISTRICT_BAND_FILE): DistrictRow[] {
  if (filePath === DISTRICT_BAND_FILE && cachedRows) return cachedRows;
  let rows: DistrictRow[];
  try {
    rows = parseDistrictBands(readFileSync(filePath, "utf8"));
  } catch {
    rows = [];
    if (!loggedMisses.has(filePath)) {
      loggedMisses.add(filePath);
      console.warn(`District sale band file is not readable: ${filePath}`);
    }
  }
  if (filePath === DISTRICT_BAND_FILE) cachedRows = rows;
  return rows;
}

export const districtSaleBandFor: ReturnType<typeof createDistrictBandMatcher> = (listing) => {
  cachedMatcher ??= createDistrictBandMatcher(loadDistrictBands());
  return cachedMatcher(listing);
};
