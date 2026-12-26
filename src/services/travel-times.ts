/**
 * Travel times from a listing to the household's places: the cache in `travel_times` and the background read from
 * openrouteservice. Only the detail route asks. A failed request writes nothing.
 */
import type { FastifyInstance } from "fastify";
import { eq, notInArray } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings, travelTimes } from "../db/schema.js";
import type { GeoPoint } from "../domain/distance.js";
import { samePoint } from "../domain/merge.js";
import type { Place } from "../domain/places.js";
import { fetchDurations, TRAVEL_MODES, TravelServiceError, type TravelMode } from "../domain/travel-times.js";
import { now as today } from "./clock.js";
import { readPlaces } from "./places-store.js";

const FRESH_MS = 90 * 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;

type Db = ReturnType<typeof getDb>;
type Cached = typeof travelTimes.$inferSelect;
type Row = Pick<typeof listings.$inferSelect, "id" | "latitude" | "longitude">;

export type TravelTimesView = {
  status: "off" | "pending" | "ready" | "failed";
  /** What is cached for these very points. `seconds` is `null` when there is no route. */
  items: { placeId: string; mode: TravelMode; seconds: number | null }[];
};

/** Drops the rows of every place that is no longer kept. */
export function forgetRemovedPlaces(db: Db, places: readonly Place[]): void {
  db.delete(travelTimes)
    .where(notInArray(travelTimes.placeId, places.map((place) => place.id)))
    .run();
}

function pointOf(row: Row): GeoPoint | null {
  return row.latitude != null && row.longitude != null ? { latitude: row.latitude, longitude: row.longitude } : null;
}

/** The cached row for a place and mode, only when both coordinate pairs are still the ones it was read for. */
function cachedFor(rows: readonly Cached[], point: GeoPoint, place: Place, mode: TravelMode): Cached | undefined {
  return rows.find(
    (row) =>
      row.placeId === place.id &&
      row.mode === mode &&
      samePoint(row.listingLatitude, row.listingLongitude, point.latitude, point.longitude) &&
      samePoint(row.placeLatitude, row.placeLongitude, place.latitude, place.longitude),
  );
}

function staleModes(rows: readonly Cached[], point: GeoPoint, places: readonly Place[]): TravelMode[] {
  const now = today().getTime();
  return TRAVEL_MODES.filter((mode) =>
    places.some((place) => {
      const found = cachedFor(rows, point, place, mode);
      return !found || now - Date.parse(found.fetchedAt) >= FRESH_MS;
    }),
  );
}

/** The request as it would be sent, so that a failed one is not repeated while a changed one is asked at once. */
function requestKey(point: GeoPoint, places: readonly Place[], mode: TravelMode): string {
  return [mode, ...[point, ...places].map((item) => `${item.latitude}:${item.longitude}`)].join(" ");
}

export function createTravelTimes(app: FastifyInstance) {
  const inflight = new Map<string, Promise<void>>();
  const failedUntil = new Map<string, number>();
  const closing = new AbortController();

  // Runs before the database plugin closes, so a late answer never writes to a closed database.
  app.addHook("onClose", async () => {
    closing.abort();
    await Promise.all(inflight.values());
  });

  const enabled = () => Boolean(app.config.ORS_API_KEY.trim() && app.config.ORS_URL);
  const coolingDown = (key: string) => Date.now() < (failedUntil.get(key) ?? 0);

  function viewOf(row: Row, rows: readonly Cached[], places: readonly Place[]): TravelTimesView {
    if (!enabled()) return { status: "off", items: [] };
    const point = pointOf(row);
    if (!point) return { status: "ready", items: [] };
    const items = places.flatMap((place) =>
      TRAVEL_MODES.flatMap((mode) => {
        const found = cachedFor(rows, point, place, mode);
        return found ? [{ placeId: place.id, mode, seconds: found.seconds }] : [];
      }),
    );
    const stale = staleModes(rows, point, places);
    if (stale.length === 0) return { status: "ready", items };
    return { status: stale.every((mode) => coolingDown(requestKey(point, places, mode))) ? "failed" : "pending", items };
  }

  const rowsOf = (id: string) => app.db.select().from(travelTimes).where(eq(travelTimes.listingId, id)).all();

  /** Cached values only, for many listings: the table and the places are read once. */
  function cached(): (row: Row) => TravelTimesView {
    const places = readPlaces(app.db);
    const byListing = new Map<string, Cached[]>();
    for (const row of app.db.select().from(travelTimes).all()) {
      const list = byListing.get(row.listingId) ?? [];
      list.push(row);
      byListing.set(row.listingId, list);
    }
    return (row) => viewOf(row, byListing.get(row.id) ?? [], places);
  }

  function store(id: string, point: GeoPoint, places: readonly Place[], mode: TravelMode, seconds: (number | null)[]) {
    // The listing may have been removed or moved, and a place too, while the answer was under way.
    const listing = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
    if (!listing || !samePoint(listing.latitude, listing.longitude, point.latitude, point.longitude)) return;
    const kept = readPlaces(app.db);
    const fetchedAt = today().toISOString();
    places.forEach((place, index) => {
      const still = kept.some((item) => item.id === place.id && samePoint(item.latitude, item.longitude, place.latitude, place.longitude));
      if (!still) return;
      const values = {
        listingLatitude: point.latitude,
        listingLongitude: point.longitude,
        placeLatitude: place.latitude,
        placeLongitude: place.longitude,
        seconds: seconds[index],
        fetchedAt,
      };
      app.db
        .insert(travelTimes)
        .values({ listingId: id, placeId: place.id, mode, ...values })
        .onConflictDoUpdate({ target: [travelTimes.listingId, travelTimes.placeId, travelTimes.mode], set: values })
        .run();
    });
  }

  async function read(id: string, point: GeoPoint, places: readonly Place[], mode: TravelMode, key: string) {
    try {
      const service = { url: app.config.ORS_URL, key: app.config.ORS_API_KEY.trim() };
      const seconds = await fetchDurations(service, mode, point, places, closing.signal);
      if (closing.signal.aborted) return;
      store(id, point, places, mode, seconds);
      failedUntil.delete(key);
    } catch (error) {
      if (closing.signal.aborted) return;
      failedUntil.set(key, Date.now() + RETRY_MS);
      // Never the key, the address or a coordinate.
      const reason = error instanceof Error ? error.name : "unknown";
      const status = error instanceof TravelServiceError ? error.status : undefined;
      app.log.warn({ listingId: id, mode, reason, status }, "Travel time lookup failed");
    }
  }

  /** The answer for a detail request: what is cached. Whatever is missing or old is read after this returns. */
  function ensure(row: Row, retry = false): TravelTimesView {
    const places = readPlaces(app.db);
    const rows = rowsOf(row.id);
    const point = pointOf(row);
    // Asked for by hand: the same requests are not held back after their last failure.
    if (retry && point) for (const mode of staleModes(rows, point, places)) failedUntil.delete(requestKey(point, places, mode));
    const view = viewOf(row, rows, places);
    if (view.status !== "pending" || !point) return view;
    for (const mode of staleModes(rows, point, places)) {
      const key = requestKey(point, places, mode);
      const job = `${row.id} ${key}`;
      if (coolingDown(key) || inflight.has(job)) continue;
      // Started on a later tick, so that the answer leaves first.
      const started = new Promise<void>((resolve) => setImmediate(resolve))
        .then(() => (closing.signal.aborted ? undefined : read(row.id, point, places, mode, key)))
        .finally(() => inflight.delete(job));
      inflight.set(job, started);
    }
    return view;
  }

  return { cached, ensure };
}
