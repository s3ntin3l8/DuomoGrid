import { berlinDate } from "./events.js";

/** What the CSV reads of a listing as the list response returns it. */
export type ExportListing = {
  id: string;
  status: string;
  notes: string | null;
  offer: { eur: number | null; answer: string | null } | null;
  passReason: string | null;
  createdAt: string;
  offlineSince: string | null;
  duplicateOf: string | null;
  reactions: { personId: string; value: string }[];
  commentCount: number;
  priceHistory: { lastChangeAt: string | null };
  analysis: {
    pricePerLivingM2: number | null;
    pricePerPlotM2: number | null;
    rentPerM2: number | null;
    monthlyTotal: number | null;
    cashToCloseEur: number | null;
    score: number | null;
    verdict: string;
  };
  listing: {
    title: string;
    offer: string;
    propertyType: string;
    city: string;
    postalCode: string | null;
    street: string | null;
    livingAreaM2: number | null;
    plotAreaM2: number | null;
    rooms: number | null;
    yearBuilt: number | null;
    priceEur: number | null;
    energyClass: string | null;
    sourceUrl: string;
  };
};

export type ExportPerson = { id: string; name: string };

type Cell = string | number | null | undefined;

/**
 * One CSV field. Text a spreadsheet would run as a formula gets a leading single quote, and anything with a comma, a
 * quote or a line break is quoted (RFC 4180). An unknown value is an empty field, never 0.
 */
export function csvCell(value: Cell): string {
  if (value == null || (typeof value === "number" && !Number.isFinite(value))) return "";
  const raw = String(value);
  // A tab or a carriage return in front is skipped by some spreadsheets, which then read the formula behind it.
  const text = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The German calendar day of a stored instant, or nothing. */
function day(instant: string | null): string | null {
  if (!instant) return null;
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? null : berlinDate(date);
}

/** A plot's price per m² of land, a purchase's per m² of living area, a rental's cold rent per m². */
function perM2({ listing, analysis }: ExportListing): number | null {
  const bought = listing.propertyType === "land" ? (analysis.pricePerPlotM2 ?? analysis.pricePerLivingM2) : analysis.pricePerLivingM2;
  const value = listing.offer === "rent" ? analysis.rentPerM2 : bought;
  return value == null ? null : Math.round(value * 100) / 100;
}

/** One row per listing under a header, with a byte-order mark so Excel reads the umlauts. */
export function exportCsv(rows: ExportListing[], people: ExportPerson[]): string {
  const titles = new Map(rows.map((row) => [row.id, row.listing.title]));
  const columns: [string, (row: ExportListing) => Cell][] = [
    ["title", (row) => row.listing.title],
    ["offer", (row) => row.listing.offer],
    ["property type", (row) => row.listing.propertyType],
    ["status", (row) => row.status],
    ["town", (row) => row.listing.city],
    ["postal code", (row) => row.listing.postalCode],
    ["street", (row) => row.listing.street],
    ["living area (m²)", (row) => row.listing.livingAreaM2],
    ["plot area (m²)", (row) => row.listing.plotAreaM2],
    ["rooms", (row) => row.listing.rooms],
    ["year built", (row) => row.listing.yearBuilt],
    ["price (EUR)", (row) => row.listing.priceEur],
    ["price per m² (EUR)", perM2],
    ["monthly total (EUR)", (row) => row.analysis.monthlyTotal],
    ["cash to close (EUR)", (row) => row.analysis.cashToCloseEur],
    ["score", (row) => row.analysis.score],
    ["verdict", (row) => row.analysis.verdict],
    ["energy class", (row) => row.listing.energyClass],
    ["offer amount (EUR)", (row) => row.offer?.eur],
    ["offer answer", (row) => row.offer?.answer],
    ["pass reason", (row) => row.passReason],
    ...people.map((person): [string, (row: ExportListing) => Cell] => [
      `rating: ${person.name}`,
      (row) => row.reactions.find((reaction) => reaction.personId === person.id)?.value,
    ]),
    ["comments", (row) => row.commentCount],
    ["saved on", (row) => day(row.createdAt)],
    ["last price change", (row) => day(row.priceHistory.lastChangeAt)],
    ["offline since", (row) => day(row.offlineSince)],
    ["portal link", (row) => row.listing.sourceUrl],
    ["notes", (row) => row.notes],
    // The same home saved twice: the title of the main listing this one is linked to.
    ["duplicate of", (row) => (row.duplicateOf ? (titles.get(row.duplicateOf) ?? row.duplicateOf) : null)],
  ];
  const lines = [
    columns.map(([name]) => csvCell(name)),
    ...rows.map((row) => columns.map(([, read]) => csvCell(read(row)))),
  ];
  return `\uFEFF${lines.map((cells) => `${cells.join(",")}\r\n`).join("")}`;
}
