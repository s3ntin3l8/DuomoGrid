/**
 * Builds reference/zensus-2022/rents-1km.csv.gz from the two unpacked census files (see SOURCE.txt).
 * Run by hand, never in CI or by the server:
 *
 *   node scripts/build-census-rents.mjs <1km CSV> <100m age and size CSV>
 */
import { createReadStream, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const OUTPUT = "reference/zensus-2022/rents-1km.csv.gz";
const MIN_FLATS = 10;
const MIN_CELLS = 5;
/** Column order of the class values in the table, as `AGE;SIZE` of the source. */
const CLASSES = [
  "alt_1990_und_frueher;klein_65qm_und_weniger",
  "alt_1990_und_frueher;gross_ueber_65qm",
  "jung_nach_1990;klein_65qm_und_weniger",
  "jung_nach_1990;gross_ueber_65qm",
];
const HEADER = "x_mp_1km;y_mp_1km;rent;flats;old_small;old_small_cells;old_large;old_large_cells;new_small;new_small_cells;new_large;new_large_cells";
const HEADER_1KM = "GITTER_ID_1km;x_mp_1km;y_mp_1km;durchschnMieteQM;AnzahlWohnungen;werterlaeuternde_Zeichen";
const HEADER_100M = "GITTER_ID_100m;x_mp_100m;y_mp_100m;GEBAEUDEALTER;WOHNUNGSGROESSE;durchschnMieteQM;Werterlaeuternde_Zeichen";

/** The rows after the header, split into columns. Another header means another file, so it stops. */
async function* rows(lines, header) {
  let first = true;
  for await (const line of lines) {
    if (first) {
      if (line.replace(/^\uFEFF/, "").trim() !== header) throw new Error(`Expected the header ${header}`);
      first = false;
    } else if (line.trim()) {
      yield line.trim().split(";");
    }
  }
}

/** The rent has a decimal comma. */
const rentOf = (text) => Number(text.replace(",", "."));
/** The number of flats has a comma for thousands. */
const countOf = (text) => Number(text.replaceAll(",", ""));
const cellOf = (x, y) => `${Math.floor(Number(x) / 1000)}:${Math.floor(Number(y) / 1000)}`;

function median(values) {
  const sorted = values.sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const value = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 100) / 100;
}

/** The table as CSV text, from the lines of the 1 km file and of the 100 m file. */
export async function buildCensusRents(lines1km, lines100m) {
  const cells = new Map();
  for await (const [, x, y, rent, flats, mark] of rows(lines1km, HEADER_1KM)) {
    if (mark === "KLAMMERN" || !(countOf(flats) >= MIN_FLATS) || !(rentOf(rent) > 0)) continue;
    cells.set(cellOf(x, y), { x: Number(x), y: Number(y), rent: rentOf(rent), flats: countOf(flats), classes: CLASSES.map(() => []) });
  }
  for await (const [, x, y, age, size, rent, mark] of rows(lines100m, HEADER_100M)) {
    const cell = cells.get(cellOf(x, y));
    if (!cell || mark === "KLAMMERN" || !(rentOf(rent) > 0)) continue;
    const index = CLASSES.indexOf(`${age};${size}`);
    if (index < 0) throw new Error(`Unknown class ${age};${size}`);
    cell.classes[index].push(rentOf(rent));
  }
  const lines = [...cells.values()]
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .map((cell) => {
      const classes = cell.classes.flatMap((values) => (values.length >= MIN_CELLS ? [median(values), values.length] : ["", ""]));
      return [cell.x, cell.y, cell.rent, cell.flats, ...classes].join(";");
    });
  return `${[HEADER, ...lines].join("\n")}\n`;
}

/** Opens the file only when it is read: `readline` drops the lines it emits before anyone listens. */
async function* fileLines(path) {
  yield* createInterface({ input: createReadStream(path, "utf8"), crlfDelay: Infinity });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [oneKm, hundredM] = process.argv.slice(2);
  if (!oneKm || !hundredM) {
    process.stderr.write("Usage: node scripts/build-census-rents.mjs <1km CSV> <100m age and size CSV>\n");
    process.exit(1);
  }
  const table = await buildCensusRents(fileLines(oneKm), fileLines(hundredM));
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, gzipSync(table, { level: 9 }));
  process.stdout.write(`Wrote ${table.split("\n").length - 2} cells to ${OUTPUT}\n`);
}
