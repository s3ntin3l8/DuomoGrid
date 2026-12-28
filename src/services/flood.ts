/**
 * The flood zone lookup for a listing and its cache in `listings.flood_*`. Only the detail route asks, and only for
 * an exact point. A failed lookup writes nothing.
 */
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { listings } from "../db/schema.js";
import { floodUrl, parseFlood, type FloodLikelihood } from "../domain/flood.js";
import { now as today } from "./clock.js";
import { createPointLookup, exactPointOf, fetchLookupText } from "./point-lookup.js";

const FRESH_MS = 180 * 24 * 60 * 60 * 1000;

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

/** The stored answer, however old. */
function answered(row: Row): FloodView | null {
  if (!row.floodCheckedAt) return null;
  if (row.floodStatus === "none") return { status: "none", likelihood: null, checkedAt: row.floodCheckedAt };
  const likelihood = row.floodLikelihood;
  if (row.floodStatus !== "mapped" || (likelihood !== "high" && likelihood !== "medium" && likelihood !== "low")) return null;
  return { status: "mapped", likelihood, checkedAt: row.floodCheckedAt };
}

/** The stored answer, while it is young enough. */
function cached(row: Row): FloodView | null {
  if (!row.floodCheckedAt || !(today().getTime() - Date.parse(row.floodCheckedAt) < FRESH_MS)) return null;
  return answered(row);
}

/**
 * The likelihood the analysis flags, from the columns alone. An old answer still counts: the list never asks again,
 * and a flag must not vanish by age.
 */
export function floodFact(row: Row, lookup: string | undefined): FloodLikelihood | null {
  if (lookup === "off" || !exactPointOf(row)) return null;
  return answered(row)?.likelihood ?? null;
}

export function createFloodLookup(app: FastifyInstance) {
  const lookup = createPointLookup(app, {
    name: "Flood",
    ask: async (point, signal) => parseFlood(await fetchLookupText(floodUrl(point.latitude, point.longitude), "Flood map", signal)),
    store: (id, found) => {
      app.db
        .update(listings)
        .set({
          floodStatus: found.status,
          floodLikelihood: found.status === "mapped" ? found.likelihood : null,
          floodCheckedAt: today().toISOString(),
        })
        .where(eq(listings.id, id))
        .run();
    },
  });

  /** The answer without asking anyone: `null` when a lookup would be needed. */
  function view(row: Row): FloodView | null {
    if (app.config.FLOOD_LOOKUP === "off") return unanswered("off");
    const point = exactPointOf(row);
    if (!point) return unanswered("needsExactPoint");
    const known = cached(row);
    if (known) return known;
    return lookup.heldBack(point) ? unanswered("failed") : null;
  }

  /** The answer for a detail request. A missing or old cache is looked up after this returns. */
  function ensure(row: Row, retry = false): FloodView {
    const point = exactPointOf(row);
    if (retry && point) lookup.release(point);
    const known = view(row);
    if (known || !point) return known ?? unanswered("needsExactPoint");
    lookup.start(row.id, point);
    return unanswered("pending");
  }

  return { view, ensure };
}
