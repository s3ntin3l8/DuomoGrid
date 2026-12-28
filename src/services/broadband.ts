/**
 * The broadband lookup for a listing and its cache in `listings.broadband_*`. Only the detail route asks, and only
 * for an exact point. A failed lookup, or a colour nobody knows, writes nothing.
 */
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { listings } from "../db/schema.js";
import {
  BROADBAND_DATA_DATE,
  BROADBAND_MAP_SIZE,
  BROADBAND_SPEEDS,
  broadbandClassAt,
  broadbandLayers,
  broadbandMapUrl,
  capabilitiesUrl,
  type BroadbandClass,
  type BroadbandShares,
} from "../domain/broadband.js";
import { now as today } from "./clock.js";
import { decodeRgbaPng } from "./png.js";
import { createPointLookup, exactPointOf, fetchLookupBytes, fetchLookupText, LOOKUP_TIMEOUT_MS } from "./point-lookup.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_MS = 180 * DAY_MS;
const SERVICE = "Breitbandatlas";

type Row = Pick<
  typeof listings.$inferSelect,
  "id" | "latitude" | "longitude" | "locationPrecision" | "broadbandJson" | "broadbandCheckedAt"
>;

export type BroadbandView = {
  status: "off" | "needsExactPoint" | "pending" | "failed" | "ready";
  /** Only for `ready`, as are the two dates. */
  shares: BroadbandShares | null;
  /** The data date of the release the answer came from, as the source note shows it. */
  dataDate: string | null;
  /** When the service answered. */
  checkedAt: string | null;
};

const unanswered = (status: Exclude<BroadbandView["status"], "ready">): BroadbandView => ({
  status,
  shares: null,
  dataDate: null,
  checkedAt: null,
});

const CLASSES: BroadbandClass[] = ["upTo10", "over10", "over50", "over75", "over95", "noHouseholds"];

/** The stored answer, while it is young enough and readable. */
function cached(row: Row): BroadbandView | null {
  const checkedAt = row.broadbandCheckedAt;
  if (!row.broadbandJson || !checkedAt || !(today().getTime() - Date.parse(checkedAt) < FRESH_MS)) return null;
  try {
    const { dataDate, shares } = JSON.parse(row.broadbandJson) as { dataDate: unknown; shares: BroadbandShares };
    if (typeof dataDate !== "string" || !BROADBAND_SPEEDS.every((speed) => CLASSES.includes(shares[speed]))) return null;
    return { status: "ready", shares, dataDate, checkedAt };
  } catch {
    return null;
  }
}

export function createBroadbandLookup(app: FastifyInstance) {
  /** The layer names, read at most once a day. A failed read is not kept. */
  let layers: { until: number; names: Promise<ReturnType<typeof broadbandLayers>> } | null = null;

  function layerNames(signal: AbortSignal) {
    if (!layers || today().getTime() >= layers.until) {
      const read = {
        until: today().getTime() + DAY_MS,
        names: fetchLookupText(capabilitiesUrl(), SERVICE, signal).then(broadbandLayers),
      };
      read.names.catch(() => {
        if (layers === read) layers = null;
      });
      layers = read;
    }
    return layers.names;
  }

  const lookup = createPointLookup(app, {
    name: "Broadband",
    ask: async (point, signal) => {
      // One deadline for the capabilities and the maps together: the desk reads a pending answer again only once.
      // A capabilities read that another listing started is older, so it ends before this deadline too.
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)]);
      const names = await layerNames(signal);
      const entries = await Promise.all(
        BROADBAND_SPEEDS.map(async (speed) => {
          const url = broadbandMapUrl(point.latitude, point.longitude, names[speed]);
          // Anything that is not such a PNG, an error report too, throws.
          const found = broadbandClassAt(decodeRgbaPng(await fetchLookupBytes(url, SERVICE, deadline), BROADBAND_MAP_SIZE));
          if (!found) throw new Error("Breitbandatlas colour is not in the legend.");
          return [speed, found] as const;
        }),
      );
      return Object.fromEntries(entries) as BroadbandShares;
    },
    store: (id, shares) => {
      app.db
        .update(listings)
        .set({
          broadbandJson: JSON.stringify({ dataDate: BROADBAND_DATA_DATE, shares }),
          broadbandCheckedAt: today().toISOString(),
        })
        .where(eq(listings.id, id))
        .run();
    },
  });

  /** The answer without asking anyone: `null` when a lookup would be needed. */
  function view(row: Row): BroadbandView | null {
    if (app.config.BROADBAND_LOOKUP === "off") return unanswered("off");
    const point = exactPointOf(row);
    if (!point) return unanswered("needsExactPoint");
    const known = cached(row);
    if (known) return known;
    return lookup.heldBack(point) ? unanswered("failed") : null;
  }

  /** The answer for a detail request. A missing or old cache is looked up after this returns. */
  function ensure(row: Row, retry = false): BroadbandView {
    const point = exactPointOf(row);
    if (retry && point) lookup.release(point);
    const known = view(row);
    if (known || !point) return known ?? unanswered("needsExactPoint");
    lookup.start(row.id, point);
    return unanswered("pending");
  }

  return { view, ensure };
}
