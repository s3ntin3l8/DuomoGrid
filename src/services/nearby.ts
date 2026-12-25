/**
 * The places near a listing: the Overpass request, one at a time because the public service is shared, and the cache
 * in `listings.nearby_json`. Only the detail route asks. A failed lookup writes nothing.
 */
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { listings } from "../db/schema.js";
import { AMENITY_CATEGORIES, overpassQuery, readOverpass, type Place, type PlacesByCategory } from "../domain/amenities.js";
import type { GeoPoint } from "../domain/distance.js";
import { samePoint } from "../domain/merge.js";
import { now as today } from "./clock.js";

const QUERY_TIMEOUT_S = 20;
const CLIENT_TIMEOUT_MS = 25_000;
const MAX_BYTES = 5 * 1024 * 1024;
const FRESH_MS = 90 * 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;

type Stored = GeoPoint & { fetchedAt: string; places: PlacesByCategory };
type Row = Pick<typeof listings.$inferSelect, "id" | "latitude" | "longitude" | "nearbyJson">;

export type NearbyView = {
  status: "off" | "pending" | "ready" | "failed";
  /** When the places were read. `null` when there are none to show. */
  fetchedAt: string | null;
  /** `null` when this point has not been searched. A category's empty list means none found within its radius. */
  categories: { key: string; label: string; radiusM: number; places: Place[] }[] | null;
};

/** What is stored for this very point. A cache for another point says nothing about this one. */
function storedFor(json: string | null, point: GeoPoint): Stored | null {
  if (!json) return null;
  try {
    const stored = JSON.parse(json) as Stored;
    if (!stored || typeof stored.fetchedAt !== "string" || !stored.places) return null;
    return samePoint(stored.latitude, stored.longitude, point.latitude, point.longitude) ? stored : null;
  } catch {
    return null;
  }
}

function viewOf(status: NearbyView["status"], stored: Stored | null): NearbyView {
  if (!stored) return { status, fetchedAt: null, categories: null };
  const categories = AMENITY_CATEGORIES.flatMap(({ key, label, radiusM }) => {
    const places = stored.places[key];
    return Array.isArray(places) ? [{ key, label, radiusM, places }] : [];
  });
  return { status, fetchedAt: stored.fetchedAt, categories };
}

async function readCapped(response: Response): Promise<string> {
  if (!response.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    // Leaving the loop cancels the download.
    if (size > MAX_BYTES) throw new Error("Overpass answer is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function fetchPlaces(endpoint: string, point: GeoPoint, signal: AbortSignal): Promise<PlacesByCategory> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "user-agent": "DuomoGrid", accept: "application/json" },
    body: new URLSearchParams({ data: overpassQuery(point, QUERY_TIMEOUT_S) }),
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(CLIENT_TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`Overpass lookup failed (${response.status}).`);
  return readOverpass(JSON.parse(await readCapped(response)), point);
}

export function createNearbyLookup(app: FastifyInstance) {
  const inflight = new Set<string>();
  const failedUntil = new Map<string, number>();
  const closing = new AbortController();
  let queue: Promise<void> = Promise.resolve();

  // Runs before the database plugin closes, so a late answer never writes to a closed database.
  app.addHook("onClose", async () => {
    closing.abort();
    await queue;
  });

  const pointKey = (point: GeoPoint) => `${point.latitude}:${point.longitude}`;
  const coolingDown = (point: GeoPoint) => Date.now() < (failedUntil.get(pointKey(point)) ?? 0);

  /** The answer without asking anyone: `null` when there is no point, or when a lookup would be needed. */
  function view(row: Row): NearbyView | null {
    if (row.latitude == null || row.longitude == null) return null;
    if (!app.config.OVERPASS_URL) return viewOf("off", null);
    const point = { latitude: row.latitude, longitude: row.longitude };
    const stored = storedFor(row.nearbyJson, point);
    if (stored && today().getTime() - Date.parse(stored.fetchedAt) < FRESH_MS) return viewOf("ready", stored);
    return coolingDown(point) ? viewOf("failed", stored) : null;
  }

  /** False once the listing was removed or its pin moved, while waiting in the queue or for the answer. */
  function stillAt(id: string, point: GeoPoint) {
    const row = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
    return row != null && samePoint(row.latitude, row.longitude, point.latitude, point.longitude);
  }

  async function lookUp(id: string, point: GeoPoint) {
    // Another listing at the same point may have failed while this one waited.
    if (closing.signal.aborted || coolingDown(point) || !stillAt(id, point)) return;
    try {
      const places = await fetchPlaces(app.config.OVERPASS_URL, point, closing.signal);
      if (closing.signal.aborted) return;
      if (!stillAt(id, point)) return;
      const stored: Stored = { ...point, fetchedAt: today().toISOString(), places };
      app.db.update(listings).set({ nearbyJson: JSON.stringify(stored) }).where(eq(listings.id, id)).run();
      failedUntil.delete(pointKey(point));
    } catch (error) {
      if (closing.signal.aborted) return;
      failedUntil.set(pointKey(point), Date.now() + RETRY_MS);
      // No coordinates and no address in the log.
      app.log.warn({ listingId: id, reason: error instanceof Error ? error.name : "unknown" }, "Nearby lookup failed");
    }
  }

  /** The answer for a detail request. A missing or old cache is looked up after this returns. */
  function ensure(row: Row): NearbyView | null {
    const known = view(row);
    if (known || row.latitude == null || row.longitude == null) return known;
    const point = { latitude: row.latitude, longitude: row.longitude };
    const key = `${row.id}:${pointKey(point)}`;
    if (!inflight.has(key)) {
      inflight.add(key);
      queue = queue.then(() => lookUp(row.id, point)).finally(() => inflight.delete(key));
    }
    return viewOf("pending", storedFor(row.nearbyJson, point));
  }

  return { view, ensure };
}
