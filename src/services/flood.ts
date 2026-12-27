/**
 * The flood zone lookup for a listing and its cache in `listings.flood_*`. Only the detail route asks, and only for
 * an exact point. A failed lookup writes nothing.
 */
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { listings } from "../db/schema.js";
import type { GeoPoint } from "../domain/distance.js";
import { floodUrl, parseFlood, type FloodLikelihood, type FloodResult } from "../domain/flood.js";
import { precisionOf, samePoint } from "../domain/merge.js";
import { readCapped } from "../domain/read-capped.js";
import { now as today } from "./clock.js";

const TIMEOUT_MS = 8000;
const FRESH_MS = 180 * 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;

type Row = Pick<
  typeof listings.$inferSelect,
  "id" | "latitude" | "longitude" | "locationPrecision" | "floodStatus" | "floodLikelihood" | "floodCheckedAt"
>;

export type FloodView = {
  status: "off" | "needsExactPoint" | "pending" | "failed" | "none" | "mapped";
  /** Only for `mapped`. */
  likelihood: FloodLikelihood | null;
  /** When the service answered. `null` without an answer. */
  checkedAt: string | null;
};

const unanswered = (status: "off" | "needsExactPoint" | "pending" | "failed"): FloodView => ({ status, likelihood: null, checkedAt: null });

/** A point with no stated precision counts as exact, as everywhere else. */
function exactPointOf(row: Row): GeoPoint | null {
  if (row.latitude == null || row.longitude == null || precisionOf(row.locationPrecision) === "approximate") return null;
  return { latitude: row.latitude, longitude: row.longitude };
}

/** The stored answer, while it is young enough. */
function cached(row: Row): FloodView | null {
  if (!row.floodCheckedAt || !(today().getTime() - Date.parse(row.floodCheckedAt) < FRESH_MS)) return null;
  if (row.floodStatus === "none") return { status: "none", likelihood: null, checkedAt: row.floodCheckedAt };
  const likelihood = row.floodLikelihood;
  if (row.floodStatus !== "mapped" || (likelihood !== "high" && likelihood !== "medium" && likelihood !== "low")) return null;
  return { status: "mapped", likelihood, checkedAt: row.floodCheckedAt };
}

async function fetchFlood(point: GeoPoint, signal: AbortSignal): Promise<FloodResult> {
  const response = await fetch(floodUrl(point.latitude, point.longitude), {
    headers: { "user-agent": "DuomoGrid" },
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`Flood lookup failed (${response.status}).`);
  return parseFlood(await readCapped(response, "Flood map"));
}

export function createFloodLookup(app: FastifyInstance) {
  const inflight = new Map<string, Promise<void>>();
  const failedUntil = new Map<string, number>();
  const closing = new AbortController();

  // Runs before the database plugin closes, so a late answer never writes to a closed database.
  app.addHook("onClose", async () => {
    closing.abort();
    await Promise.all(inflight.values());
  });

  const pointKey = (point: GeoPoint) => `${point.latitude}:${point.longitude}`;

  /** The answer without asking anyone: `null` when a lookup would be needed. */
  function view(row: Row): FloodView | null {
    if (app.config.FLOOD_LOOKUP === "off") return unanswered("off");
    const point = exactPointOf(row);
    if (!point) return unanswered("needsExactPoint");
    const known = cached(row);
    if (known) return known;
    return Date.now() < (failedUntil.get(pointKey(point)) ?? 0) ? unanswered("failed") : null;
  }

  async function lookUp(id: string, point: GeoPoint) {
    try {
      const found = await fetchFlood(point, closing.signal);
      if (closing.signal.aborted) return;
      // The listing may be gone or its pin moved while the answer was on its way.
      const row = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
      if (!row || !samePoint(row.latitude, row.longitude, point.latitude, point.longitude)) return;
      app.db
        .update(listings)
        .set({
          floodStatus: found.status,
          floodLikelihood: found.status === "mapped" ? found.likelihood : null,
          floodCheckedAt: today().toISOString(),
        })
        .where(eq(listings.id, id))
        .run();
      failedUntil.delete(pointKey(point));
    } catch (error) {
      if (closing.signal.aborted) return;
      failedUntil.set(pointKey(point), Date.now() + RETRY_MS);
      // No coordinates and no address in the log.
      app.log.warn({ listingId: id, reason: error instanceof Error ? error.name : "unknown" }, "Flood lookup failed");
    }
  }

  /** The answer for a detail request. A missing or old cache is looked up after this returns. */
  function ensure(row: Row, retry = false): FloodView {
    const point = exactPointOf(row);
    // Asked for by hand: the point is not held back after its last failure.
    if (retry && point) failedUntil.delete(pointKey(point));
    const known = view(row);
    if (known || !point) return known ?? unanswered("needsExactPoint");
    const key = `${row.id}:${pointKey(point)}`;
    if (!inflight.has(key)) {
      inflight.set(key, lookUp(row.id, point).finally(() => inflight.delete(key)));
    }
    return unanswered("pending");
  }

  return { view, ensure };
}
