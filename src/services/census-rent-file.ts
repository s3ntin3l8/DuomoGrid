import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { censusRent, parseCensusRents, type CensusRent, type CensusRentHome, type CensusRentTable } from "../domain/valuation/census-rent.js";

const CENSUS_RENT_FILE = resolve("reference/zensus-2022/rents-1km.csv.gz");
const loggedMisses = new Set<string>();
let cachedTable: CensusRentTable | undefined;

export function loadCensusRents(filePath = CENSUS_RENT_FILE): CensusRentTable {
  if (filePath === CENSUS_RENT_FILE && cachedTable) return cachedTable;
  let table: CensusRentTable;
  try {
    table = parseCensusRents(gunzipSync(readFileSync(filePath)).toString("utf8"));
  } catch {
    table = new Map();
    if (!loggedMisses.has(filePath)) {
      loggedMisses.add(filePath);
      console.warn(`Census rent file is not readable: ${filePath}`);
    }
  }
  if (filePath === CENSUS_RENT_FILE) cachedTable = table;
  return table;
}

export function censusRentFor(home: CensusRentHome): CensusRent | null {
  return censusRent(loadCensusRents(), home);
}
