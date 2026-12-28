/**
 * Mapped river flood zones from the WMS of the Bundesanstalt für Gewässerkunde (BfG), which holds what the states
 * report. Shown as a fact with its source: no score or verdict reads it, only the `flood_zone` flag. No zone is not "no risk".
 */
import { wmsPointUrl } from "./bodenrichtwert.js";

const ENDPOINT = "https://geoportal.bafg.de/arcgis1/services/INSPIRE/NZ/MapServer/WMSServer";
const LAYER = "NZ.HazardArea";

export type FloodLikelihood = "high" | "medium" | "low";

export type FloodResult = { status: "none" } | { status: "mapped"; likelihood: FloodLikelihood };

/** The service's words. The most frequent comes first, and it wins when several zones cover the point. */
const LIKELIHOODS: [string, FloodLikelihood][] = [
  ["high", "high"],
  ["medium", "medium"],
  ["low/extrem", "low"],
];

export function floodUrl(latitude: number, longitude: number): string {
  return wmsPointUrl({ endpoint: ENDPOINT, layer: LAYER, format: "text/xml", featureCount: 10 }, latitude, longitude);
}

/**
 * Reads a `GetFeatureInfo` answer. Anything that is not clearly one (an HTML page, an exception report, a cut-off
 * body, a likelihood nobody knows) throws, so it is a failed lookup and never "no zone".
 */
export function parseFlood(body: string): FloodResult {
  // The service sends no comments, so none are stripped: one would fail the lookup.
  const root = /^(?:<\?xml[^>]*\?>\s*)?<FeatureInfoResponse\b[^>]*?(?:\/>|>([\s\S]*)<\/FeatureInfoResponse>)$/.exec(body.trim());
  if (!root) throw new Error("Flood answer is not a FeatureInfoResponse.");
  const found = new Set<string>();
  const rest = (root[1] ?? "").replace(/<FIELDS\b([^>]*?)(?:\/>|>\s*<\/FIELDS>)/g, (_zone, attributes: string) => {
    const likelihood = /\bLikelihoodOfOccurrence="([^"]*)"/.exec(attributes)?.[1];
    if (!LIKELIHOODS.some(([word]) => word === likelihood)) throw new Error("Flood zone with an unknown likelihood.");
    found.add(likelihood as string);
    return "";
  });
  if (rest.trim() !== "") throw new Error("Flood answer holds something other than zones.");
  const worst = LIKELIHOODS.find(([word]) => found.has(word));
  return worst ? { status: "mapped", likelihood: worst[1] } : { status: "none" };
}
