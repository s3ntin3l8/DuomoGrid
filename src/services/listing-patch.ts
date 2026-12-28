/**
 * A change to a saved listing, as `PATCH /listings/:id` and the MCP `update_listing` tool both take it.
 * Checking writes nothing, so a change can be proposed before it is made.
 */
import { desc, eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings, observations } from "../db/schema.js";
import { readPlannedArea } from "../domain/build-project.js";
import { correctionsAfterPatch, parseCorrections, serializeCorrections } from "../domain/corrections.js";
import { readHeatingInFee } from "../domain/heating-in-fee.js";
import { exactPoint } from "../domain/ingest.js";
import { readFacts } from "../domain/listing-facts.js";
import { clearedBroadband, clearedBrw, clearedFlood, clearedHeritage, keptBrw, precisionOf, samePoint } from "../domain/merge.js";
import { readOffer } from "../domain/offer.js";
import { LISTING_STATUSES } from "../domain/types.js";
import { readRenovation } from "../domain/renovation.js";
import { readUnitsPatch } from "../domain/units.js";
import { readValuationPatch } from "../domain/valuation/inputs.js";
import { checkRentChoicePatch } from "./rent-index-store.js";

type Db = ReturnType<typeof getDb>;
type Row = typeof listings.$inferSelect;

export type CheckedPatch = {
  ok: true;
  /** `offlineSince` and `updatedAt` are dated when the change is applied. */
  columns: Partial<typeof listings.$inferInsert>;
  /** The offline mark the body sets, if it sets one. */
  offline: boolean | undefined;
  /** Null unless the body changes the price. `to` is null when it clears it. */
  priceChange: { from: number | null; to: number | null } | null;
};

function newestPrice(db: Db, listingId: string): number | null {
  const newest = db
    .select({ priceEur: observations.priceEur })
    .from(observations)
    .where(eq(observations.listingId, listingId))
    .orderBy(desc(observations.seenAt))
    .limit(1)
    .all()[0];
  return newest?.priceEur ?? null;
}

export function checkListingPatch(db: Db, row: Row, body: Record<string, unknown>): CheckedPatch | { ok: false; error: string } {
  const parsed = readFacts(body, row);
  if (!parsed.ok) return parsed;
  const facts = parsed.facts;
  const offered = readOffer(body, row);
  if (!offered.ok) return offered;
  const budgeted = readRenovation(body, row);
  if (!budgeted.ok) return budgeted;
  // A condo fee corrected in the same request counts.
  const inFee = readHeatingInFee(body, {
    offer: row.offer,
    condoFeeEur: facts.condoFeeEur !== undefined ? facts.condoFeeEur : row.condoFeeEur,
  });
  if (!inFee.ok) return inFee;
  // A type corrected in the same request counts.
  const planned = readPlannedArea(body, { propertyType: facts.propertyType ?? row.propertyType });
  if (!planned.ok) return planned;
  const united = readUnitsPatch(body, { ...row, propertyType: facts.propertyType ?? row.propertyType });
  if (!united.ok) return united;
  const valued = readValuationPatch(body, row);
  if (!valued.ok) return valued;
  const badChoice = checkRentChoicePatch(db, body, { ...row, ...facts });
  if (badChoice) return { ok: false, error: badChoice };
  if (Object.prototype.hasOwnProperty.call(body, "offline") && typeof body.offline !== "boolean") {
    return { ok: false, error: "offline must be true or false." };
  }
  const notes = typeof body.notes === "string" ? body.notes.slice(0, 4000) : row.notes;
  const nextStatus =
    (LISTING_STATUSES as readonly unknown[]).includes(body.status) ? (body.status as string) : row.status;
  const wantsClear = body.clearPoint === true;
  const wantsMove = Object.prototype.hasOwnProperty.call(body, "latitude") || Object.prototype.hasOwnProperty.call(body, "longitude");
  if (wantsClear && wantsMove) return { ok: false, error: "Send a point or clearPoint, not both." };
  let latitude = row.latitude;
  let longitude = row.longitude;
  let locationPrecision: "exact" | "approximate" | null = precisionOf(row.locationPrecision);
  if (wantsClear) {
    latitude = null;
    longitude = null;
    locationPrecision = null;
  } else if (wantsMove) {
    const placed = exactPoint(body.latitude, body.longitude);
    if (!placed) return { ok: false, error: "A point needs both coordinates in range." };
    // Sending the stored numbers back does not make an approximate point exact.
    if (!samePoint(row.latitude, row.longitude, placed.latitude, placed.longitude)) locationPrecision = "exact";
    latitude = placed.latitude;
    longitude = placed.longitude;
  }
  const pointMoved = !samePoint(row.latitude, row.longitude, latitude, longitude);
  const brw = pointMoved ? clearedBrw() : keptBrw(row);
  const priceTouched = facts.priceEur !== undefined;
  const nextPrice = facts.priceEur ?? null;
  const previousPrice = priceTouched ? newestPrice(db, row.id) : null;
  const priceChanged = priceTouched && previousPrice !== nextPrice;
  const columns = {
    notes,
    status: nextStatus,
    ...offered.changes,
    ...budgeted.changes,
    ...inFee.changes,
    ...planned.changes,
    ...valued.changes,
    ...united.changes,
    latitude,
    longitude,
    locationPrecision,
    ...brw,
    ...(pointMoved ? { ...clearedFlood(), ...clearedHeritage(), ...clearedBroadband() } : {}),
    livingAreaM2: facts.livingAreaM2 !== undefined ? facts.livingAreaM2 : row.livingAreaM2,
    plotAreaM2: facts.plotAreaM2 !== undefined ? facts.plotAreaM2 : row.plotAreaM2,
    rooms: facts.rooms !== undefined ? facts.rooms : row.rooms,
    city: facts.city !== undefined ? facts.city : row.city,
    district: facts.district !== undefined ? facts.district : row.district,
    state: facts.state !== undefined ? facts.state : row.state,
    propertyType: facts.propertyType ?? row.propertyType,
    yearBuilt: facts.yearBuilt !== undefined ? facts.yearBuilt : row.yearBuilt,
    energyClass: facts.energyClass !== undefined ? facts.energyClass : row.energyClass,
    condoFeeEur: facts.condoFeeEur !== undefined ? facts.condoFeeEur : row.condoFeeEur,
    commissionPercent: facts.commissionPercent !== undefined ? facts.commissionPercent : row.commissionPercent,
    commissionText: facts.commissionText !== undefined ? facts.commissionText : row.commissionText,
    energySource: facts.energySource !== undefined ? facts.energySource : row.energySource,
    heatingSystem: facts.heatingSystem !== undefined ? facts.heatingSystem : row.heatingSystem,
    energyKwh: facts.energyKwh !== undefined ? facts.energyKwh : row.energyKwh,
    yearRefurbished: facts.yearRefurbished !== undefined ? facts.yearRefurbished : row.yearRefurbished,
    street: facts.street !== undefined ? facts.street : row.street,
    postalCode: facts.postalCode !== undefined ? facts.postalCode : row.postalCode,
    coldRentEur: priceChanged && row.offer === "rent" ? nextPrice : row.coldRentEur,
  };
  return {
    ok: true,
    columns,
    offline: typeof body.offline === "boolean" ? body.offline : undefined,
    priceChange: priceChanged ? { from: previousPrice, to: nextPrice } : null,
  };
}

/** Writes a checked change. `row` is the listing it was checked against. */
export function applyListingPatch(
  db: Db,
  row: Row,
  checked: CheckedPatch,
  { now, rawJson }: { now: string; rawJson: string },
): void {
  // Setting it again keeps the first date.
  const offlineSince = checked.offline === true ? (row.offlineSince ?? now) : checked.offline === false ? null : row.offlineSince;
  const { corrections, restoredPrecision } = correctionsAfterPatch(parseCorrections(row.correctionsJson), row, {
    ...row,
    ...checked.columns,
  });
  const columns = {
    ...checked.columns,
    // Back on the portal's point, it is as precise as the portal's was.
    ...(restoredPrecision !== undefined ? { locationPrecision: restoredPrecision } : {}),
    correctionsJson: serializeCorrections(corrections),
  };
  db.transaction((tx) => {
    tx.update(listings).set({ ...columns, offlineSince, updatedAt: now }).where(eq(listings.id, row.id)).run();
    if (!checked.priceChange) return;
    tx.insert(observations).values({
      listingId: row.id,
      seenAt: now,
      priceEur: checked.priceChange.to,
      coldRentEur: row.offer === "rent" ? checked.priceChange.to : row.coldRentEur,
      warmRentEur: row.warmRentEur,
      condoFeeEur: checked.columns.condoFeeEur,
      rawJson,
    }).run();
  });
}
