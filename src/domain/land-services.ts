/**
 * The official land value services by state. A coordinate goes only to the service of the listing's own state.
 * The year is part of the key, so a cached answer is asked again when a service moves to a new one.
 */
import { featureInfoUrl, parseBodenrichtwert, wmsPointUrl, type Bodenrichtwert } from "./bodenrichtwert.js";
import { parseBerlin, parseBrandenburg, parseHesse, parseLowerSaxony } from "./land-parsers.js";
import type { StateId } from "./types.js";

export type LandSource = {
  state: StateId;
  key: string;
  name: string;
  attribution: string | null;
  accept: string;
  url: (latitude: number, longitude: number) => string;
  parse: (body: string) => Bodenrichtwert;
};

/** More than one zone can touch the query box, and they must all be seen to tell whether they agree. */
const FEATURES = 10;

function source(
  state: StateId,
  year: number,
  query: { endpoint: string; layer: string; format: string; extra?: Record<string, string> },
  rest: Pick<LandSource, "name" | "attribution" | "parse">,
): LandSource {
  return {
    state,
    key: `${state}-${year}`,
    accept: query.format,
    // WMS 1.3 requires STYLES, and Berlin, Brandenburg and Lower Saxony refuse a query without it.
    url: (latitude, longitude) =>
      wmsPointUrl({ ...query, featureCount: FEATURES, extra: { STYLES: "", ...query.extra } }, latitude, longitude),
    ...rest,
  };
}

const BAVARIA: LandSource = {
  state: "BY",
  key: "BY-2026",
  name: "BORIS-Bayern",
  attribution: null,
  accept: "text/plain",
  url: featureInfoUrl,
  parse: parseBodenrichtwert,
};

const SERVICES: Partial<Record<StateId, LandSource>> = {
  BY: BAVARIA,
  BE: source(
    "BE",
    2026,
    { endpoint: "https://gdi.berlin.de/services/wms/brw2026", layer: "brw2026", format: "text/plain" },
    { name: "Geoportal Berlin", attribution: null, parse: parseBerlin },
  ),
  BB: source(
    "BB",
    2026,
    { endpoint: "https://isk.geobasis-bb.de/ows/boris_wms", layer: "bbv_pg_zobau_2026", format: "text/xml;subtype=gml/3.2.1" },
    { name: "BORIS Brandenburg", attribution: "© GeoBasis-DE/LGB, dl-de/by-2-0", parse: parseBrandenburg },
  ),
  HE: source(
    "HE",
    2024,
    {
      endpoint: "https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-maps.ows",
      layer: "hboris2024_feature",
      format: "text/plain",
    },
    { name: "BORIS Hessen", attribution: null, parse: parseHesse },
  ),
  NI: source(
    "NI",
    2026,
    {
      endpoint: "https://opendata.lgln.niedersachsen.de/doorman/noauth/boris_wms",
      layer: "Bauland",
      format: "text/xml",
      // This server refuses a feature query that names no image format.
      extra: { FORMAT: "image/png" },
    },
    { name: "BORIS Niedersachsen", attribution: "© GDI-NI, dl-de/by-2-0", parse: parseLowerSaxony },
  ),
};

/** An unresolved state asks Bavaria. A state without a service gives `null`. */
export function landSourceFor(state: StateId | null): LandSource | null {
  return state == null ? BAVARIA : (SERVICES[state] ?? null);
}

/** Answers cached before the source was recorded all came from Bavaria's current service. */
export function sameLandSource(cached: string | null, source: LandSource): boolean {
  return (cached || BAVARIA.key) === source.key;
}

export async function fetchBodenrichtwert(
  state: StateId | null,
  latitude: number,
  longitude: number,
  fetcher: typeof fetch = fetch,
): Promise<Bodenrichtwert> {
  const service = landSourceFor(state);
  if (!service) return { status: "none" };
  const response = await fetcher(service.url(latitude, longitude), {
    signal: AbortSignal.timeout(8000),
    headers: { accept: service.accept },
  });
  if (!response.ok) throw new Error(`Bodenrichtwert lookup failed (${response.status}).`);
  return service.parse(await response.text());
}
