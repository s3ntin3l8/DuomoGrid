/**
 * The construction price index for residential buildings from Destatis GENESIS, table 61261-0002.
 *
 * Destatis publishes it quarterly with 2021 = 100; the cost method wants 2010 = 100, so the newest
 * quarter is divided by the average of the four quarters of 2010 from the same table.
 */

import { fetchTable, genesisNumber, headerOf, type GenesisCredentials, type GenesisFailure } from "./genesis.js";

const TABLE = "61261-0002";

/** With VAT, residential buildings, construction work on the building. */
const WANTED_CODES = ["STEMW1", "BPNBK", "BAULEISTBW"];

/**
 * Without `startyear` the answer holds only the current year, and without the filter it is
 * thousands of rows. The rows are still selected by code, in case the filter is ignored.
 */
const REQUEST_FIELDS = {
  startyear: "2010",
  classifyingvariable1: "BAUAR1",
  classifyingkey1: "BPNBK",
  classifyingvariable2: "STEMW1",
  classifyingkey2: "STEMW1",
  classifyingvariable3: "BAUAR4",
  classifyingkey3: "BAULEISTBW",
};

/** The month each quarter is reported in. */
const QUARTERS: Record<string, number> = { MONAT02: 1, MONAT05: 2, MONAT08: 3, MONAT11: 4 };

const BASE_YEAR = "2010";

export type ConstructionIndex = {
  /** The index with 2010 = 100, to one decimal. */
  value: number;
  /** The quarter it belongs to, as "YYYY-Qn". */
  asOf: string;
  source: string;
  fetchedAt: string;
};

/**
 * The newest published quarter converted to 2010 = 100, or null when there is none or a quarter of
 * 2010 is missing.
 */
export function findConstructionIndex(rows: string[][]): { value: number; asOf: string } | null {
  const header = headerOf(rows);
  const valueIndex = header.indexOf("value");
  const timeIndex = header.indexOf("time");
  const codeColumns = header.flatMap((name, index) => (/^\d+_variable_attribute_code$/.test(name) ? [index] : []));
  if (valueIndex < 0 || timeIndex < 0) return null;

  const figures = new Map<string, number>();
  for (const row of rows.slice(1)) {
    const codes = codeColumns.map((column) => row[column] ?? "");
    if (!WANTED_CODES.every((code) => codes.includes(code))) continue;
    const year = row[timeIndex] ?? "";
    const quarter = codes.map((code) => QUARTERS[code]).find((found) => found != null);
    const value = genesisNumber(row[valueIndex] ?? "");
    // A quarter that is not published yet is "...", and an index is never zero.
    if (!/^\d{4}$/.test(year) || quarter == null || value == null || value <= 0) continue;
    figures.set(`${year}-Q${quarter}`, value);
  }

  let base = 0;
  for (const quarter of [1, 2, 3, 4]) {
    const value = figures.get(`${BASE_YEAR}-Q${quarter}`);
    if (value == null) return null;
    base += value / 4;
  }
  const newest = [...figures.keys()].sort().at(-1);
  if (!newest) return null;
  return { value: Math.round((figures.get(newest)! / base) * 1000) / 10, asOf: newest };
}

/** Fetch the index. Without an account, or when the table cannot be read, there is none. */
export async function fetchConstructionIndex(
  credentials: GenesisCredentials | null,
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
  onFailure: (failure: GenesisFailure) => void = () => undefined,
): Promise<ConstructionIndex | null> {
  if (!credentials || !credentials.username) return null;
  let found: ReturnType<typeof findConstructionIndex>;
  try {
    found = findConstructionIndex(await fetchTable(TABLE, credentials, fetcher, REQUEST_FIELDS));
  } catch (error) {
    onFailure({ table: TABLE, reason: (error as Error).message });
    return null;
  }
  if (!found) {
    onFailure({ table: TABLE, reason: "The table holds no usable figure." });
    return null;
  }
  return {
    ...found,
    source: "Statistisches Bundesamt, Baupreisindizes für Wohngebäude",
    fetchedAt: now.toISOString(),
  };
}
