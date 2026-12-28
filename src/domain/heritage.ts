/**
 * Heritage protection from the WMS of the Bayerisches Landesamt für Denkmalpflege (BLfD), Bavaria only. Shown as a
 * fact with its source: no score or verdict reads it, only the `heritage_protected` flag. The service names no open licence, so only the kind, the
 * file number, the name and the address are read, never the long descriptions. Nothing found is not "not protected".
 */
import { wmsPointUrl } from "./bodenrichtwert.js";

const ENDPOINT = "https://geoservices.bayern.de/od/wms/gdi/v1/denkmal";

export type HeritageKind = "building" | "group" | "site";

export type HeritageItem = { kind: HeritageKind; id: string; name: string | null; address: string | null };

/** The service's layers, in the order the desk lists them, with the key that holds each one's name. */
const LAYERS: Record<string, { kind: HeritageKind; nameKey: string | null }> = {
  einzeldenkmalO: { kind: "building", nameKey: "tradobjbez" },
  bauensembleO: { kind: "group", nameKey: "bezeichnung" },
  bodendenkmalO: { kind: "site", nameKey: null },
};
const ORDER: HeritageKind[] = ["building", "group", "site"];

export function heritageUrl(latitude: number, longitude: number): string {
  const layer = Object.keys(LAYERS).join(",");
  return wmsPointUrl({ endpoint: ENDPOINT, layer, format: "text/plain", featureCount: 10 }, latitude, longitude);
}

const HEADER = "GetFeatureInfo results:";
const NOTHING = "Search returned no results.";

/**
 * Reads a `text/plain` `GetFeatureInfo` answer. A key counts only at the start of its line, behind the indent the
 * service gives a feature's keys: a description runs over several unindented lines. Anything that is neither a list
 * of features with file numbers nor "no results" (an HTML page, an exception report) throws, so it is a failed lookup
 * and never an empty list.
 */
export function parseHeritage(body: string): HeritageItem[] {
  const text = body.trim();
  const rest = text.startsWith(HEADER) ? text.slice(HEADER.length).trim() : text;
  if (rest === NOTHING) return [];
  if (!text.startsWith(HEADER)) throw new Error("Heritage answer is not a GetFeatureInfo answer.");

  const features: { layer: string; keys: Map<string, string> }[] = [];
  let layer: string | null = null;
  let keys: Map<string, string> | null = null;
  for (const line of rest.split(/\r?\n/)) {
    const heading = /^Layer '([^']*)'\s*$/.exec(line);
    if (heading) {
      if (!Object.hasOwn(LAYERS, heading[1])) throw new Error("Heritage answer names an unknown layer.");
      layer = heading[1];
      keys = null;
    } else if (layer && /^\s*Feature \d+:\s*$/.test(line)) {
      keys = new Map();
      features.push({ layer, keys });
    } else if (keys) {
      // The value runs to the last quote of the line: it may hold quotes and equals signs of its own.
      const pair = /^ {4}(\w+) = '([\s\S]*)'\s*$/.exec(line);
      if (pair && !keys.has(pair[1])) keys.set(pair[1], pair[2].trim());
    }
  }
  if (!features.length) throw new Error("Heritage answer holds no feature.");

  const items = features.map(({ layer: name, keys: found }): HeritageItem => {
    const { kind, nameKey } = LAYERS[name];
    const id = found.get("aktennummer");
    if (!id) throw new Error("Heritage feature without a file number.");
    return {
      kind,
      id,
      name: (nameKey && found.get(nameKey)) || null,
      address: (kind === "building" && found.get("adresse")) || null,
    };
  });
  return items.sort((left, right) => ORDER.indexOf(left.kind) - ORDER.indexOf(right.kind));
}
