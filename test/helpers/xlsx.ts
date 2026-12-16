import { deflateRawSync } from "node:zlib";

/** A deflated zip with one entry per name. The reader does not check the CRC, so it stays 0. */
export function makeZipOf(entries: Record<string, string>): Uint8Array<ArrayBuffer> {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(content);
    const payload = deflateRawSync(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);

    locals.push(local, nameBytes, payload);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + payload.length;
  }
  const directory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, eocd]));
}

/** A cell of the sheet: text goes to the shared strings, null is an empty cell. */
export type Cell = string | number | null;

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A one-sheet xlsx laid out the way the oil bulletin is written. */
export function makeXlsx(rows: Cell[][], extra: Record<string, string> = {}): Uint8Array<ArrayBuffer> {
  const shared: string[] = [];
  const sheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const reference = `${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`;
      // An empty cell is self-closing, not left out.
      if (value === null) return `<c r="${reference}" s="3"/>`;
      if (typeof value === "number") return `<c r="${reference}" s="3"><v>${value}</v></c>`;
      shared.push(value);
      return `<c r="${reference}" s="2" t="s"><v>${shared.length - 1}</v></c>`;
    });
    return `<row r="${rowIndex + 1}">${cells.join("")}</row>`;
  });
  return makeZipOf({
    "[Content_Types].xml": "<Types/>",
    ...extra,
    "xl/worksheets/sheet1.xml": `<worksheet><cols><col min="1" max="1"/></cols><sheetData>${sheetRows.join("")}</sheetData></worksheet>`,
    "xl/sharedStrings.xml": `<sst>${shared.map((text) => `<si><t xml:space="preserve">${escape(text)}</t></si>`).join("")}</sst>`,
  });
}

export const HEATING_OIL_HEADER = " Gas oil de chauffage Heating gas oil Heizöl (II)";

/** The bulletin as published: the header, the date and units, then one row per country. */
export function makeBulletin(
  germany: Cell = 1592.9,
  {
    date = 46363,
    unit = "1000 l",
    extra = {},
    fillerRows = 0,
  }: { date?: Cell; unit?: string; extra?: Record<string, string>; fillerRows?: number } = {},
): Uint8Array<ArrayBuffer> {
  return makeXlsx([
    ["in EUR", "Euro-super 95  (I)", "Gas oil automobile", HEATING_OIL_HEADER, "Fuel oil"],
    [date, "1000 l", "1000 l", unit, "t"],
    ["France", 1954.35, 1962.28, 1471.44, 600],
    ["Germany", 1925, 2080, germany, 760],
    // Rows nothing reads, to grow the sheet. They repeat, so they deflate to very little.
    ...Array.from({ length: fillerRows }, (): Cell[] => [1, 1, 1, 1, 1]),
  ], extra);
}
