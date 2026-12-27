/**
 * The Destatis GENESIS client: one POST per table, a zip holding one flat csv back, and the parsing
 * of that file. What each table means belongs to the module that reads it.
 */

import { readZipEntry } from "./zip.js";

const GENESIS_BASE = "https://genesis.destatis.de/genesisWS/rest/2020/data/tablefile";
const TIMEOUT_MS = 15_000;
/** GENESIS's own code for too many requests at once on one account. */
const TOO_MANY_REQUESTS = 6;
/** How long to wait before each further attempt after that code. */
const RETRY_WAITS_MS = [2_000, 5_000];
/** How much of GENESIS's own explanation an error carries. */
const CONTENT_MAX = 500;

/** The pause between attempts, replaceable so tests do not sit through it. */
export const genesisRetry = {
  wait: (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** A GENESIS table that could not be read, and why. */
export type GenesisFailure = { table: string; reason: string };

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

/** Settles when the request before the next one has ended. */
let previous: Promise<unknown> = Promise.resolve();

/**
 * Run one GENESIS call after the one before it has ended, however that ended. GENESIS limits how
 * many requests an account may have open and can still count one that has just ended.
 */
function inTurn<T>(call: () => Promise<T>): Promise<T> {
  const result = previous.then(call);
  previous = result.catch(() => undefined);
  return result;
}

/** GENESIS explains a refusal as JSON, where a good answer is a zip. */
function refusalOf(bytes: Uint8Array): { code: unknown; content: unknown } | null {
  if (bytes[0] !== "{".charCodeAt(0)) return null;
  try {
    const body = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    return { code: body.Code, content: body.Content };
  } catch {
    return null;
  }
}

/** The text without the user name (which may be the token) and the password. */
function withoutCredentials(text: string, credentials: GenesisCredentials): string {
  return [credentials.username, credentials.password].reduce<string>(
    (result, secret) => (secret ? result.replaceAll(secret, "***") : result),
    text,
  );
}

async function sendTable(
  body: string,
  headers: Record<string, string>,
  credentials: GenesisCredentials,
  fetcher: typeof fetch,
): Promise<Uint8Array> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetcher(GENESIS_BASE, {
      method: "POST",
      body,
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const bytes = new Uint8Array(await response.arrayBuffer());
    const refusal = refusalOf(bytes);
    if (response.ok && !refusal) return bytes;
    const wait = RETRY_WAITS_MS[attempt];
    if (Number(refusal?.code) === TOO_MANY_REQUESTS && wait != null) {
      await genesisRetry.wait(wait);
      continue;
    }
    const code = refusal?.code == null ? "" : `, code ${String(refusal.code)}`;
    const content = typeof refusal?.content === "string" ? `: ${withoutCredentials(refusal.content, credentials).slice(0, CONTENT_MAX)}` : "";
    throw new Error(withoutCredentials(`GENESIS lookup failed (${response.status}${code})`, credentials) + (content || "."));
  }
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
  const buffer = await inTurn(() => sendTable(body.toString(), headers, credentials, fetcher)).catch((error: unknown) => {
    // A failure of the request itself may quote a header, so it is cleaned too. No `cause`, for the same reason.
    throw new Error(withoutCredentials(error instanceof Error ? error.message : String(error), credentials));
  });
  // The answer is a zip holding one csv.
  const text = await readZipCsv(buffer);
  return parseGenesisCsv(text);
}
