import type { GeoPoint } from "./distance.js";
import { readCapped } from "./read-capped.js";

/** The ways of travel that are asked about, and openrouteservice's profile for each. */
export const TRAVEL_MODES = ["car", "bicycle", "foot"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

const PROFILES: Record<TravelMode, string> = { car: "driving-car", bicycle: "cycling-regular", foot: "foot-walking" };

const TRAVEL_TIMEOUT_MS = 10_000;

/** A refusal by the service. It carries the status only, never the key, the address or a coordinate. */
export class TravelServiceError extends Error {
  constructor(readonly status: number) {
    super(`openrouteservice request failed (${status}).`);
    this.name = "TravelServiceError";
  }
}

/** One row from the listing to each place. `null` is no route; anything but a duration or `null` is a bad answer. */
export function readDurations(body: unknown, count: number): (number | null)[] {
  const durations = (body as { durations?: unknown } | null)?.durations;
  const row: unknown = Array.isArray(durations) ? durations[0] : null;
  if (!Array.isArray(row) || row.length !== count) throw new Error("openrouteservice answered without the durations.");
  return row.map((value: unknown) => {
    if (value === null) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new Error("openrouteservice answered with a duration that is none.");
    }
    return Math.round(value);
  });
}

/** Seconds from `origin` to each destination, in their order. One matrix request; coordinates are longitude first. */
export async function fetchDurations(
  service: { url: string; key: string },
  mode: TravelMode,
  origin: GeoPoint,
  destinations: readonly GeoPoint[],
  signal: AbortSignal,
): Promise<(number | null)[]> {
  const response = await fetch(`${service.url.replace(/\/+$/, "")}/v2/matrix/${PROFILES[mode]}`, {
    method: "POST",
    headers: { authorization: service.key, "content-type": "application/json", accept: "application/json", "user-agent": "DuomoGrid" },
    body: JSON.stringify({
      locations: [origin, ...destinations].map((point) => [point.longitude, point.latitude]),
      sources: [0],
      destinations: destinations.map((_, index) => index + 1),
      metrics: ["duration"],
    }),
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(TRAVEL_TIMEOUT_MS)]),
  });
  if (!response.ok) throw new TravelServiceError(response.status);
  return readDurations(JSON.parse(await readCapped(response, "openrouteservice")), destinations.length);
}
