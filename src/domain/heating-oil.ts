/**
 * The consumer price of heating oil in Germany, including taxes, from the European Commission's
 * Weekly Oil Bulletin. It needs no account. The bulletin is a small xlsx with one sheet: a header
 * row, a row with the date and the unit of each column, and one row per country.
 *
 * Nothing here is a score input on its own: the desk proposes the rate, and only an accepted
 * value reaches the analysis. Anything missing or unexpected reads as null, never as zero.
 */

import { readZipEntry } from "./zip.js";

const BULLETIN_URL = "https://energy.ec.europa.eu/document/download/264c2d0f-f161-4ea3-a777-78faae59bea0_en";
const SOURCE = "European Commission, Weekly Oil Bulletin";
const TIMEOUT_MS = 15_000;
/** The file is about 17 KB, so anything near this is not the file this expects. */
const MAX_BYTES = 2 * 1024 * 1024;

/** The energy in a litre of heating oil. */
export const KWH_PER_LITRE = 10;

/** Outside this range, in EUR per 1,000 litres, the cell is not a heating oil price. */
const MIN_EUR_PER_1000_LITRES = 300;
const MAX_EUR_PER_1000_LITRES = 5000;

/** Day zero of the Excel date serial. */
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 24 * 60 * 60 * 1000;

export type HeatingOilPrice = {
  /** Euro per kWh, including taxes. */
  eurPerKwh: number;
  /** The published figure, euro per 1,000 litres. */
  eurPer1000Litres: number;
  /** The date of the prices, as "YYYY-MM-DD". */
  asOf: string;
  source: string;
  /** When the price was fetched, as an ISO timestamp. */
  fetchedAt: string;
};

/** A cell's content. Text stays a string, so a number typed as text is never read as a price. */
type CellValue = string | number;

/** The text of a string item: all its text runs. Nothing matched on here holds an XML entity. */
function textOf(xml: string): string {
  return [...xml.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((run) => run[1] ?? "").join("");
}

/** The filled cells of a sheet by their reference, such as "D13". */
function readCells(sheet: string, shared: string[]): Map<string, CellValue> {
  const cells = new Map<string, CellValue>();
  // An empty cell is written self-closing. It is matched first, so it never takes the next
  // cell's value as its own.
  for (const match of sheet.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attributes = match[1] ?? "";
    const body = match[2];
    const reference = /\br="([A-Z]+\d+)"/.exec(attributes)?.[1];
    if (!reference || body === undefined) continue;
    const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
    if (raw === undefined || raw.trim() === "") continue;
    const type = /\bt="(\w+)"/.exec(attributes)?.[1] ?? "n";
    if (type === "s") {
      const text = shared[Number(raw)];
      if (text !== undefined) cells.set(reference, text);
    } else if (type === "n" && Number.isFinite(Number(raw))) {
      cells.set(reference, Number(raw));
    }
  }
  return cells;
}

/**
 * The date of the prices. The bulletin has carried it both as an Excel serial and as text in the
 * form "YYYY-MM-DD".
 */
function readDate(value: CellValue | undefined): string | null {
  let time: number;
  if (typeof value === "number") {
    time = EXCEL_EPOCH_MS + Math.floor(value) * DAY_MS;
  } else {
    const text = value?.trim() ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    time = Date.parse(`${text}T00:00:00Z`);
    // A day that does not exist, such as 31 February, rolls over. It is not a date.
    if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text) return null;
  }
  // A small or huge number is some other figure, not a date of a price.
  if (!(time >= Date.UTC(2000, 0, 1) && time < Date.UTC(2100, 0, 1))) return null;
  return new Date(time).toISOString().slice(0, 10);
}

/** The price per 1,000 litres and its date, or null when the sheet does not carry them. */
function readPrice(cells: Map<string, CellValue>): { eurPer1000Litres: number; asOf: string } | null {
  let header: { column: string; row: number } | null = null;
  let germanyRow: number | null = null;
  for (const [reference, value] of cells) {
    if (typeof value !== "string") continue;
    const [, column, row] = /^([A-Z]+)(\d+)$/.exec(reference) ?? [];
    if (!column || !row) continue;
    if (!header && value.includes("Heating gas oil")) header = { column, row: Number(row) };
    if (germanyRow === null && value.trim() === "Germany") germanyRow = Number(row);
  }
  if (!header || germanyRow === null) return null;
  // The row under the header holds the date in its first column and each column's unit.
  const unitRow = header.row + 1;
  const unit = cells.get(`${header.column}${unitRow}`);
  if (typeof unit !== "string" || unit.trim().replace(/\s+/g, " ").toLowerCase() !== "1000 l") return null;
  const asOf = readDate(cells.get(`A${unitRow}`));
  if (!asOf) return null;
  const price = cells.get(`${header.column}${germanyRow}`);
  if (typeof price !== "number" || price < MIN_EUR_PER_1000_LITRES || price > MAX_EUR_PER_1000_LITRES) return null;
  return { eurPer1000Litres: price, asOf };
}

/** The body, or a throw as soon as it grows past the limit. */
async function readBody(response: Response): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new Error("The oil bulletin is too large.");
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

async function readEntryText(bytes: Uint8Array, matches: (name: string) => boolean): Promise<string | null> {
  const data = await readZipEntry(bytes, matches, MAX_BYTES);
  return data ? new TextDecoder().decode(data) : null;
}

/** The newest heating oil price for Germany, or null when it cannot be read. Never throws. */
export async function fetchHeatingOilPrice(
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<HeatingOilPrice | null> {
  try {
    const response = await fetcher(BULLETIN_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const bytes = await readBody(response);
    const sheet = await readEntryText(bytes, (name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name));
    if (!sheet) return null;
    const strings = (await readEntryText(bytes, (name) => name === "xl/sharedStrings.xml")) ?? "";
    const shared = [...strings.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((item) => textOf(item[1] ?? ""));
    const price = readPrice(readCells(sheet, shared));
    if (!price) return null;
    return {
      // Four decimals, the precision the desk shows.
      eurPerKwh: Math.round((price.eurPer1000Litres / (1000 * KWH_PER_LITRE)) * 10_000) / 10_000,
      eurPer1000Litres: price.eurPer1000Litres,
      asOf: price.asOf,
      source: SOURCE,
      fetchedAt: now.toISOString(),
    };
  } catch {
    return null;
  }
}
