/**
 * The mechanism behind a lookup about a listing's point that runs after the detail answer (flood zones, heritage
 * protection): one request at a time per listing and point, a failed point held back, and nothing written for a
 * listing that moved or once the server is closing.
 */
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { listings } from "../db/schema.js";
import type { GeoPoint } from "../domain/distance.js";
import { precisionOf, samePoint } from "../domain/merge.js";
import { readCapped, readCappedBytes } from "../domain/read-capped.js";

/** The desk reads a pending lookup again after 9 s (`web/src/usePointLookup.ts`), so this has to stay shorter. */
export const LOOKUP_TIMEOUT_MS = 8000;
const RETRY_MS = 5 * 60 * 1000;

/** A point with no stated precision counts as exact, as everywhere else. */
export function exactPointOf(row: {
  latitude: number | null;
  longitude: number | null;
  locationPrecision: string | null;
}): GeoPoint | null {
  if (row.latitude == null || row.longitude == null || precisionOf(row.locationPrecision) === "approximate") return null;
  return { latitude: row.latitude, longitude: row.longitude };
}

/** A request to an outside service, inside the limits every such request has. */
async function fetchLookup(url: string, service: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(url, {
    headers: { "user-agent": "DuomoGrid" },
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`${service} lookup failed (${response.status}).`);
  return response;
}

/** The text an outside service answers with, read up to 5 MB. */
export async function fetchLookupText(url: string, service: string, signal: AbortSignal): Promise<string> {
  return readCapped(await fetchLookup(url, service, signal), service);
}

/** The same for an image. */
export async function fetchLookupBytes(url: string, service: string, signal: AbortSignal): Promise<Buffer> {
  return readCappedBytes(await fetchLookup(url, service, signal), service);
}

export function createPointLookup<T>(
  app: FastifyInstance,
  options: {
    /** For the log. */
    name: string;
    ask: (point: GeoPoint, signal: AbortSignal) => Promise<T>;
    /** Called only while the listing still has this point. */
    store: (id: string, answer: T) => void;
  },
) {
  const inflight = new Map<string, Promise<void>>();
  const failedUntil = new Map<string, number>();
  const closing = new AbortController();

  // Runs before the database plugin closes, so a late answer never writes to a closed database.
  app.addHook("onClose", async () => {
    closing.abort();
    await Promise.all(inflight.values());
  });

  const pointKey = (point: GeoPoint) => `${point.latitude}:${point.longitude}`;

  async function lookUp(id: string, point: GeoPoint) {
    try {
      const answer = await options.ask(point, closing.signal);
      if (closing.signal.aborted) return;
      // The listing may be gone or its pin moved while the answer was on its way.
      const row = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
      if (!row || !samePoint(row.latitude, row.longitude, point.latitude, point.longitude)) return;
      options.store(id, answer);
      failedUntil.delete(pointKey(point));
    } catch (error) {
      if (closing.signal.aborted) return;
      failedUntil.set(pointKey(point), Date.now() + RETRY_MS);
      // No coordinates and no address in the log.
      app.log.warn({ listingId: id, reason: error instanceof Error ? error.name : "unknown" }, `${options.name} lookup failed`);
    }
  }

  return {
    heldBack: (point: GeoPoint) => Date.now() < (failedUntil.get(pointKey(point)) ?? 0),
    /** Asked for by hand: the point is not held back after its last failure. */
    release: (point: GeoPoint) => void failedUntil.delete(pointKey(point)),
    start(id: string, point: GeoPoint) {
      const key = `${id}:${pointKey(point)}`;
      if (!inflight.has(key)) {
        inflight.set(key, lookUp(id, point).finally(() => inflight.delete(key)));
      }
    },
  };
}
