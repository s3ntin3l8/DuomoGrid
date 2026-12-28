/**
 * Fixed-line broadband around a point from the WMS of the Bundesnetzagentur's Breitbandatlas, which refuses
 * `GetFeatureInfo`: a small map is asked for and the colour of the 100 m grid cell is read. Shown as a fact with its
 * source: no score, verdict or flag reads it. The figure is for the cell, not for the address.
 */
const ENDPOINT = "https://breitbandatlas-wms.gigabit-grundbuch.online/WMS/Breitbandatlas";

/**
 * The data date of the release in use, as the source note has to show it. The service does not say it anywhere; it
 * is listed in the WMS documentation (chapter "Datenstand"), so change it with each release.
 */
export const BROADBAND_DATA_DATE = "06.2026";

export const BROADBAND_SPEEDS = ["fibre", "1000", "200", "100", "50"] as const;
export type BroadbandSpeed = (typeof BROADBAND_SPEEDS)[number];

/** The share of the cell's households, in the legend's five classes. */
export type BroadbandClass = "upTo10" | "over10" | "over50" | "over75" | "over95" | "noHouseholds";

export type BroadbandShares = Record<BroadbandSpeed, BroadbandClass>;

const householdPrefix = (speed: string) => `Festnetz__100m_Gitter__Privathaushalte_≥_${speed}_Mbit/s`;
const PREFIXES: Record<BroadbandSpeed, string> = {
  fibre: "Festnetz__100m_Gitter__Glasfaser_(FTTB/H)_≥_1000_Mbit/s",
  "1000": householdPrefix("1000"),
  "200": householdPrefix("200"),
  "100": householdPrefix("100"),
  "50": householdPrefix("50"),
};
/** The fibre layer of businesses has the same name up to its number, so the group above decides. */
const GROUP = "Privathaushalte";

export function capabilitiesUrl(): string {
  return `${ENDPOINT}?${new URLSearchParams({ SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetCapabilities" })}`;
}

const text = (value: string) => value.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim();

/**
 * The household layers in a capabilities document. Their number suffix changes between data releases. Throws unless
 * each is found exactly once.
 */
export function broadbandLayers(capabilities: string): Record<BroadbandSpeed, string> {
  const tokens = capabilities
    .replace(/<Style\b[\s\S]*?<\/Style>/g, "")
    .matchAll(/<Layer\b[^>]*>|<\/Layer>|<(Name|Title)>([\s\S]*?)<\/\1>/g);
  const open: { title: string }[] = [];
  const names: string[] = [];
  for (const [token, tag, value] of tokens) {
    if (token.startsWith("<Layer")) open.push({ title: "" });
    else if (token === "</Layer>") open.pop();
    else if (tag === "Title" && open.length) open[open.length - 1].title = text(value);
    // A layer's name comes before its title, so only the groups above it have one here.
    else if (tag === "Name" && open.some((layer) => layer.title === GROUP)) names.push(text(value));
  }
  return Object.fromEntries(
    BROADBAND_SPEEDS.map((speed) => {
      const prefix = PREFIXES[speed];
      const found = names.filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)));
      if (found.length !== 1) throw new Error("Breitbandatlas capabilities lack a layer.");
      return [speed, found[0]];
    }),
  ) as Record<BroadbandSpeed, string>;
}

/** Pixels on each side: about 1 m each, so a cell's outline is thin and the middle pixel is the point. */
export const BROADBAND_MAP_SIZE = 31;
const HALF_BOX_M = 15;
const METRES_PER_DEGREE = 111_320;

/** A `GetMap` of a 30 m box around the point. In WMS 1.3.0 EPSG:4326 takes latitude first. */
export function broadbandMapUrl(latitude: number, longitude: number, layer: string): string {
  const dLat = HALF_BOX_M / METRES_PER_DEGREE;
  const dLon = dLat / Math.cos((latitude * Math.PI) / 180);
  const bbox = [latitude - dLat, longitude - dLon, latitude + dLat, longitude + dLon].map((value) => value.toFixed(7));
  return `${ENDPOINT}?${new URLSearchParams({
    SERVICE: "WMS",
    VERSION: "1.3.0",
    REQUEST: "GetMap",
    LAYERS: layer,
    STYLES: "",
    CRS: "EPSG:4326",
    BBOX: bbox.join(","),
    WIDTH: String(BROADBAND_MAP_SIZE),
    HEIGHT: String(BROADBAND_MAP_SIZE),
    FORMAT: "image/png32",
    TRANSPARENT: "TRUE",
  })}`;
}

export type Pixel = [red: number, green: number, blue: number, alpha: number];

/** The legend's colours. */
const LEGEND: [BroadbandClass, number, number, number][] = [
  ["upTo10", 254, 249, 216],
  ["over10", 252, 228, 177],
  ["over50", 204, 230, 232],
  ["over75", 102, 179, 185],
  ["over95", 51, 111, 145],
];
/** Per channel. The closest two legend colours are 39 apart. */
const TOLERANCE = 8;

/** The class a colour stands for, `null` for a colour the legend does not have. Transparent is a cell without households. */
export function broadbandClassOf([red, green, blue, alpha]: Pixel): BroadbandClass | null {
  if (alpha === 0) return "noHouseholds";
  if (alpha < 250) return null;
  let best: BroadbandClass | null = null;
  let distance = TOLERANCE + 1;
  for (const [name, r, g, b] of LEGEND) {
    const off = Math.max(Math.abs(red - r), Math.abs(green - g), Math.abs(blue - b));
    if (off < distance) [best, distance] = [name, off];
  }
  return best;
}

/** How far from the middle a colour is still read, in pixels: enough to step off a cell's dark outline. */
const REACH = 3;

/** The class at the middle of the pixels of a `GetMap` answer. */
export function broadbandClassAt(pixels: Pixel[][]): BroadbandClass | null {
  const middle = (BROADBAND_MAP_SIZE - 1) / 2;
  const offsets: [number, number][] = [];
  for (let y = -REACH; y <= REACH; y++) for (let x = -REACH; x <= REACH; x++) offsets.push([x, y]);
  offsets.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));
  for (const [x, y] of offsets) {
    const found = broadbandClassOf(pixels[middle + y][middle + x]);
    if (found) return found;
  }
  return null;
}
