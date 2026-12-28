/**
 * The heritage lookup for a listing in Bavaria and its cache in `listings.heritage_*`. Only the detail route asks,
 * and only for an exact point. A failed lookup writes nothing.
 */
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { listings } from "../db/schema.js";
import { heritageUrl, parseHeritage, type HeritageItem, type HeritageKind } from "../domain/heritage.js";
import { resolveState } from "../domain/reference.js";
import type { Assumptions, StateId } from "../domain/types.js";
import { now as today } from "./clock.js";
import { createPointLookup, exactPointOf, fetchLookupText } from "./point-lookup.js";

const FRESH_MS = 180 * 24 * 60 * 60 * 1000;

/** The types the desk shows the answer for. Nothing is sent for any other. */
const TYPES = new Set(["apartment", "house", "multi", "land"]);

type Row = Pick<
  typeof listings.$inferSelect,
  | "id"
  | "state"
  | "postalCode"
  | "propertyType"
  | "latitude"
  | "longitude"
  | "locationPrecision"
  | "heritageJson"
  | "heritageCheckedAt"
>;

export type HeritageView = {
  status: "off" | "notCovered" | "needsExactPoint" | "pending" | "failed" | "ready";
  /** Only for `ready`. Empty means nothing was found at the point, not that nothing protects the home. */
  items: HeritageItem[];
  /** When the service answered. `null` without an answer. */
  checkedAt: string | null;
};

const unanswered = (status: Exclude<HeritageView["status"], "ready">): HeritageView => ({ status, items: [], checkedAt: null });

/** The map covers Bavaria only, and only the types the desk shows the answer for. */
function covered(row: Row, assumptions: Assumptions): boolean {
  const state = resolveState({ state: row.state as StateId | null, postalCode: row.postalCode }, assumptions).id;
  return state === "BY" && TYPES.has(row.propertyType);
}

/** The stored answer, however old. */
function answered(row: Row): HeritageView | null {
  if (row.heritageJson == null || !row.heritageCheckedAt) return null;
  try {
    const items: unknown = JSON.parse(row.heritageJson);
    return Array.isArray(items) ? { status: "ready", items: items as HeritageItem[], checkedAt: row.heritageCheckedAt } : null;
  } catch {
    return null;
  }
}

/** The stored answer, while it is young enough. */
function cached(row: Row): HeritageView | null {
  if (!row.heritageCheckedAt || !(today().getTime() - Date.parse(row.heritageCheckedAt) < FRESH_MS)) return null;
  return answered(row);
}

/**
 * The kinds of protection the analysis flags, from the columns alone. An old answer still counts, as for the flood
 * zone. Empty when nothing is known or nothing was found.
 */
export function heritageFact(row: Row, assumptions: Assumptions, lookup: string | undefined): HeritageKind[] {
  if (lookup === "off" || !covered(row, assumptions) || !exactPointOf(row)) return [];
  return [...new Set(answered(row)?.items.map((item) => item.kind))];
}

export function createHeritageLookup(app: FastifyInstance) {
  const lookup = createPointLookup(app, {
    name: "Heritage",
    ask: async (point, signal) => parseHeritage(await fetchLookupText(heritageUrl(point.latitude, point.longitude), "Heritage map", signal)),
    store: (id, items) => {
      app.db
        .update(listings)
        .set({ heritageJson: JSON.stringify(items), heritageCheckedAt: today().toISOString() })
        .where(eq(listings.id, id))
        .run();
    },
  });

  /** The answer without asking anyone: `null` when a lookup would be needed. */
  function view(row: Row, assumptions: Assumptions): HeritageView | null {
    if (app.config.HERITAGE_LOOKUP === "off") return unanswered("off");
    if (!covered(row, assumptions)) return unanswered("notCovered");
    const point = exactPointOf(row);
    if (!point) return unanswered("needsExactPoint");
    const known = cached(row);
    if (known) return known;
    return lookup.heldBack(point) ? unanswered("failed") : null;
  }

  /** The answer for a detail request. A missing or old cache is looked up after this returns. */
  function ensure(row: Row, assumptions: Assumptions, retry = false): HeritageView {
    const point = exactPointOf(row);
    if (retry && point) lookup.release(point);
    const known = view(row, assumptions);
    if (known || !point) return known ?? unanswered("needsExactPoint");
    lookup.start(row.id, point);
    return unanswered("pending");
  }

  return { view, ensure };
}
