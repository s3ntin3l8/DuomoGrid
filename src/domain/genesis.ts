/**
 * The Destatis GENESIS client: one POST per table, a zip holding one flat csv back, and the parsing
 * of that file. What each table means belongs to the module that reads it.
 */

import { readZipEntry } from "./zip.js";

const GENESIS_BASE = "https://genesis.destatis.de/genesisWS/rest/2020/data/tablefile";
const TIMEOUT_MS = 15_000;

export type GenesisCredentials = {
  /** The 32-character GENESIS personal token, or the 10-character user name. */
  username: string;
  /** The password. Omitted when a token is used. */
  password?: string;
};

function cell(text: string): string {
  return text.trim().replace(/^"(.*)"$/s, "$1").trim();
}

/**
 * Parse a GENESIS flat-file CSV into its records.
 *
 * The flat file is semicolon-delimited with a German decimal comma. Each record is one value, with
 * the variables that describe it in labelled columns.
 */
export function parseGenesisCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          current += '"';
          index += 1;
        } else quoted = false;
      } else current += char ?? "";
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ";") {
      row.push(cell(current));
      current = "";
    } else if (char === "\n") {
      row.push(cell(current));
      current = "";
      if (row.length > 1) rows.push(row);
      row = [];
    } else if (char !== "\r") {
      current += char ?? "";
    }
  }
  if (current !== "" || row.length > 0) {
    row.push(cell(current));
    if (row.length > 1) rows.push(row);
  }
  return rows;
}

/** The header row, with the column names in lower case. */
export function headerOf(rows: string[][]): string[] {
  const first = rows[0] ?? [];
  return first.map((name) => name.trim().toLowerCase());
}

/** A German decimal comma, or a plain number. A figure that is not a number is not a value. */
export function genesisNumber(raw: string): number | null {
  const text = raw.trim();
  if (!text || text === "-" || text === "..." || text === "x" || text === "/") return null;
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

/** Read the single csv out of the zip GENESIS answers with. */
export async function readZipCsv(bytes: Uint8Array): Promise<string> {
  const data = await readZipEntry(bytes, (name) => name.toLowerCase().endsWith(".csv"));
  if (!data) throw new Error("The GENESIS answer holds no csv file.");
  return new TextDecoder().decode(data);
}

/**
 * Fetch one table. `fields` are the form fields a table needs on top of the common ones, such as a
 * first year or a filter on one of its variables.
 */
export async function fetchTable(
  table: string,
  credentials: GenesisCredentials,
  fetcher: typeof fetch,
  fields: Record<string, string> = {},
): Promise<string[][]> {
  const body = new URLSearchParams({
    name: table,
    area: "all",
    format: "ffcsv",
    language: "de",
    compress: "false",
    transpose: "false",
    contents: "",
    ...fields,
  });
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
    username: credentials.username,
  };
  // A token needs no password. Sending an empty one is harmless, but leaving it out is clearer.
  if (credentials.password) headers.password = credentials.password;
  const response = await fetcher(GENESIS_BASE, {
    method: "POST",
    body: body.toString(),
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`GENESIS lookup failed (${response.status}).`);
  const buffer = await response.arrayBuffer();
  // The answer is a zip holding one csv.
  const text = await readZipCsv(new Uint8Array(buffer));
  return parseGenesisCsv(text);
}
