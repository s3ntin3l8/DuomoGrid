/**
 * Readers for the land value answers outside Bavaria. Only building land counts, as one positive number.
 * An answer that is not recognisably the service's own throws, so it counts as a failed lookup and is not cached.
 * So does a building-land value that is there but not written the way the service writes it.
 * Berlin, Brandenburg and Lower Saxony write a decimal point; only Hesse writes German numbers.
 */
import { parseGermanLandValue, type Bodenrichtwert } from "./bodenrichtwert.js";

type Zone = { name: string | null; use: string | null; eurPerM2: number | null; stichtag: string | null };

function unrecognised(): never {
  throw new Error("Bodenrichtwert lookup failed (unrecognised answer).");
}

function parsePointValue(raw: string | null): number | null {
  if (raw == null) return null;
  if (!/^\d+(\.\d+)?$/.test(raw)) unrecognised();
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Hesse's number is German. A zero is no value; anything else the number cannot be read from is not an answer. */
function parseHesseValue(raw: string): number | null {
  const value = parseGermanLandValue(raw);
  if (value == null && !/^0+(,0+)?$/.test(raw)) unrecognised();
  return value;
}

/** Several different values at one point are not guessed between. */
function single(zones: Zone[]): Bodenrichtwert {
  const values = new Set(zones.map((zone) => zone.eurPerM2));
  const [first] = zones;
  if (!first || values.size !== 1 || first.eurPerM2 == null || !first.name) return { status: "none" };
  const zone = first.use ? `${first.name} (${first.use})` : first.name;
  return { status: "published", zone, eurPerM2: first.eurPerM2, stichtag: first.stichtag };
}

/** `key = value` and `key = 'value'` lines of a text answer. */
function lines(block: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const line of block.split("\n")) {
    const match = /^\s*(\w+) = (.*?)\s*$/.exec(line);
    if (!match) continue;
    const value = (match[2] as string).replace(/^'(.*)'$/, "$1").trim();
    if (value && value !== "null" && value !== "-") found.set(match[1] as string, value);
  }
  return found;
}

/** Berlin names building land by the start of the use: residential, mixed, commercial, special. Not `LF-` or `SF-`. */
const BERLIN_BUILDING_USE = /^(W|M\d?|G[Bp]?|S)([\s-]|$)/;

export function parseBerlin(body: string): Bodenrichtwert {
  if (body.trim() === "no features were found") return { status: "none" };
  if (!body.startsWith("Results for FeatureType")) unrecognised();
  const features = body
    .split(/^-{10,}$/m)
    .map(lines)
    .filter((fields) => fields.has("brwid"));
  if (!features.length) unrecognised();
  return single(
    features
      .filter((fields) => BERLIN_BUILDING_USE.test(fields.get("nutzung") ?? ""))
      .map((fields) => ({
        name: [fields.get("bezirk"), fields.get("brwid")].filter(Boolean).join(" "),
        use: fields.get("nutzung") ?? null,
        eurPerM2: parsePointValue(fields.get("brw") ?? null),
        stichtag: fields.get("stichtag") ?? null,
      })),
  );
}

export function parseHesse(body: string): Bodenrichtwert {
  if (!body.startsWith("GetFeatureInfo results:")) unrecognised();
  if (body.includes("Search returned no results.")) return { status: "none" };
  const blocks = body.split(/^\s*Feature \d+:\s*$/m).slice(1);
  // Asked of the raw text: a zone may leave the field empty (`-`), but the service must still send it.
  if (!blocks.length || blocks.some((block) => !block.includes("ENTW_KLART = "))) unrecognised();
  const features = blocks.map(lines);
  return single(
    features
      .filter((fields) => fields.get("ENTW_KLART") === "Baureifes Land")
      .flatMap((fields) => {
        const name = [fields.get("GENA"), fields.get("WNUM")].filter(Boolean).join(" ");
        // One entry per use: `1500 EUR/m²`, or `Wohnbaufläche: 1.500 EUR/m²;…`.
        // A trailing separator is not an entry. A zone with no value at all stays one, so no other is picked over it.
        const entries = (fields.get("BRW") ?? "")
          .split(";")
          .map((entry) => entry.trim())
          .filter(Boolean);
        return (entries.length ? entries : [""]).map((entry) => {
          const match = /^(?:(.*):\s*)?([\d.,]+) EUR\/m²$/.exec(entry);
          if (!match && entry) unrecognised();
          return {
            name,
            use: match?.[1] ?? fields.get("NUTA_KLART") ?? null,
            eurPerM2: match ? parseHesseValue(match[2] as string) : null,
            stichtag: fields.get("STAG") ?? null,
          };
        });
      }),
  );
}

/** Use codes of the AdV code list `BR_Art_Nutzung`, building land only: Brandenburg sends the number, Lower Saxony the letters. */
const USES: [code: string, letters: string, label: string][] = [
  ["1100", "W", "Wohnbaufläche"],
  ["1110", "WS", "Kleinsiedlungsgebiet"],
  ["1120", "WR", "reines Wohngebiet"],
  ["1130", "WA", "allgemeines Wohngebiet"],
  ["1140", "WB", "besonderes Wohngebiet"],
  ["1200", "M", "gemischte Baufläche"],
  ["1210", "MD", "Dorfgebiet"],
  ["1220", "MDW", "Dörfliches Wohngebiet"],
  ["1230", "MI", "Mischgebiet"],
  ["1240", "MK", "Kerngebiet"],
  ["1250", "MU", "Urbanes Gebiet"],
  ["1300", "G", "gewerbliche Baufläche"],
  ["1310", "GE", "Gewerbegebiet"],
  ["1320", "GI", "Industriegebiet"],
  ["1400", "S", "Sonderbaufläche"],
  ["1410", "SE", "Sondergebiet für Erholung"],
  ["1420", "SO", "sonstiges Sondergebiet"],
  ["1500", "GB", "Baufläche für Gemeinbedarf"],
];

function useName(code: string | null): string | null {
  if (!code) return null;
  return USES.find(([number, letters]) => code === number || code === letters)?.[2] ?? code;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The text of the first element with this local name, whatever its namespace prefix. */
function element(block: string, name: string): string | null {
  const match = new RegExp(`<(?:[\\w.-]+:)?${name}(?:\\s[^>]*)?>([^<]*)<`).exec(block);
  const text = match?.[1]?.replace(/&(amp|lt|gt|quot|apos);/g, (_, key: string) => ENTITIES[key] as string).trim();
  return text || null;
}

/** The zones of a GML answer. An empty collection is a valid "nothing here". */
function gmlZones(body: string, buildingLand: string, use: (block: string) => string | null): Bodenrichtwert {
  const root = /<((?:[\w.-]+:)?FeatureCollection)\b[^>]*?(\/?)>/.exec(body);
  if (!root || (!root[2] && !body.includes(`</${root[1]}>`))) unrecognised();
  const members = body.split(/<(?:[\w.-]+:)?featureMember>/).slice(1);
  if (!members.length) return { status: "none" };
  // Lower Saxony also sends conversion tables as members; only a zone has a development state.
  const zones = members.filter((block) => element(block, "entwicklungszustand"));
  if (!zones.length) unrecognised();
  return single(
    zones
      .filter((block) => element(block, "entwicklungszustand") === buildingLand)
      .map((block) => ({
        name: element(block, "bodenrichtwertzoneName") ?? element(block, "bodenrichtwertNummer"),
        use: useName(use(block)),
        eurPerM2: parsePointValue(element(block, "bodenrichtwert")),
        stichtag: element(block, "stichtag"),
      })),
  );
}

export function parseBrandenburg(body: string): Bodenrichtwert {
  return gmlZones(body, "1000", (block) => /BR_Art_Nutzung\/(\d+)/.exec(block)?.[1] ?? null);
}

export function parseLowerSaxony(body: string): Bodenrichtwert {
  return gmlZones(body, "B", (block) => element(block, "art"));
}
