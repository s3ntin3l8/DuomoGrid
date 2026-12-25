import { fold } from "./reference.js";
import type { HouseKind } from "./valuation/tables.js";

const LAND_NAME: Record<string, string> = {
  BW: "Baden-Württemberg",
  BY: "Bayern",
  BE: "Berlin",
  BB: "Brandenburg",
  HB: "Bremen",
  HH: "Hamburg",
  HE: "Hessen",
  MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen",
  NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz",
  SL: "Saarland",
  SN: "Sachsen",
  ST: "Sachsen-Anhalt",
  SH: "Schleswig-Holstein",
  TH: "Thüringen",
};

export type DistrictRow = {
  name: string;
  stateName: string;
  year: number;
  detached: string | null;
  terraced: string | null;
  apartment: string | null;
  smallMulti: string | null;
  largeMulti: string | null;
};

/** The homes a published band covers. */
export type BandGroup = "apartment" | "detached" | "terraced" | "smallMulti" | "largeMulti";

export type DistrictSaleBand = {
  name: string;
  stateName: string;
  year: number;
  band: string;
  /** The property type the band applies to. */
  kind: "apartment" | "house" | "multi";
  group: BandGroup;
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch ?? "";
    } else if (ch === '"') quoted = true;
    else if (ch === ";") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch ?? "";
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function bandCell(value: string | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text || text === "-" || text.toUpperCase() === "NA") return null;
  return text;
}

export function parseDistrictBands(csv: string): DistrictRow[] {
  const table = parseCsv(csv);
  const header = table[0] ?? [];
  const column = (name: string) => header.findIndex((cell) => cell.trim() === name);
  const name = column("Subkr_Name_kurz");
  const year = column("BERJ");
  const land = column("B_Land_Name");
  const detached = column("Abb_4_55");
  const apartment = column("Abb_4_92");
  // A table without one of these still gives the bands above; a missing column reads as empty cells.
  const terraced = column("Abb_4_60");
  const smallMulti = column("Abb_4_115");
  const largeMulti = column("Abb_4_121");
  if (name < 0 || year < 0 || land < 0 || detached < 0 || apartment < 0) return [];
  const rows: DistrictRow[] = [];
  for (const cells of table.slice(1)) {
    const parsedYear = Number(cells[year]);
    const place = (cells[name] ?? "").trim();
    if (!place || !Number.isInteger(parsedYear)) continue;
    rows.push({
      name: place,
      stateName: (cells[land] ?? "").trim(),
      year: parsedYear,
      detached: bandCell(cells[detached]),
      terraced: bandCell(cells[terraced]),
      apartment: bandCell(cells[apartment]),
      smallMulti: bandCell(cells[smallMulti]),
      largeMulti: bandCell(cells[largeMulti]),
    });
  }
  return rows;
}

function indexBands(rows: readonly DistrictRow[]): Map<string, DistrictRow[]> {
  const byKey = new Map<string, DistrictRow[]>();
  for (const row of rows) {
    const name = fold(row.name);
    if (!name) continue;
    const key = `${row.year}:${name}`;
    const list = byKey.get(key);
    if (list) list.push(row);
    else byKey.set(key, [row]);
  }
  return byKey;
}

function latestYear(rows: readonly DistrictRow[]): number {
  return rows.reduce((max, row) => Math.max(max, row.year), 0);
}

function pick(index: Map<string, DistrictRow[]>, year: number, label: string, state: string | null): DistrictRow | null {
  const key = fold(label);
  if (!key) return null;
  const named = index.get(`${year}:${key}`);
  if (!named || named.length === 0) return null;
  if (state) {
    const land = LAND_NAME[state];
    const inState = land ? named.filter((row) => row.stateName === land) : [];
    return inState.length === 1 ? inState[0] ?? null : null;
  }
  return named.length === 1 ? named[0] ?? null : null;
}

type DistrictQuery = {
  offer: string;
  propertyType: string;
  city: string;
  district: string | null;
  state: string | null;
  /** The owner's kind of house. Without one a house counts as detached. */
  houseKind?: HouseKind | null;
  /** The owner's number of homes. A `multi` without one has no band. */
  homes?: number | null;
};

function groupOf(query: DistrictQuery): { kind: DistrictSaleBand["kind"]; group: BandGroup } | null {
  const { propertyType, houseKind, homes } = query;
  if (propertyType === "apartment") return { kind: "apartment", group: "apartment" };
  if (propertyType === "house") return { kind: "house", group: houseKind === "end" || houseKind === "middle" ? "terraced" : "detached" };
  if (propertyType !== "multi" || homes == null || homes < 3 || homes > 20) return null;
  return { kind: "multi", group: homes <= 6 ? "smallMulti" : "largeMulti" };
}

export function createDistrictBandMatcher(rows: readonly DistrictRow[]): (query: DistrictQuery) => DistrictSaleBand | null {
  const year = latestYear(rows);
  const index = indexBands(rows);
  return (query) => {
    if (!year || query.offer !== "buy") return null;
    const wanted = groupOf(query);
    if (!wanted) return null;
    const hit = pick(index, year, query.city, query.state) ?? (query.district ? pick(index, year, query.district, query.state) : null);
    if (!hit) return null;
    // Only the wanted group's cell: an empty one never borrows another group's figure.
    const band = hit[wanted.group];
    if (!band) return null;
    return { name: hit.name, stateName: hit.stateName, year: hit.year, band, ...wanted };
  };
}
