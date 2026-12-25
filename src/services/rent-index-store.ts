/** The owner's rent indexes, one JSON list in `settings`. */
import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { settings } from "../db/schema.js";
import { parseValuation } from "../domain/valuation/inputs.js";
import { checkRentIndexChoice, MAX_RENT_INDEXES, parseRentIndex, type RentIndex, type RentIndexPlace } from "../domain/valuation/rent-index.js";
import type { StateId } from "../domain/types.js";

type Db = ReturnType<typeof getDb>;
const KEY = "rentIndexes";

/** Read back through the parser. An entry that no longer parses is dropped. */
export function readRentIndexes(db: Db): RentIndex[] {
  const row = db.select().from(settings).where(eq(settings.key, KEY)).all()[0];
  if (!row) return [];
  let stored: unknown;
  try {
    stored = JSON.parse(row.value);
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  return stored
    .flatMap((item) => {
      const parsed = parseRentIndex(item);
      return parsed.ok ? [parsed.index] : [];
    })
    .slice(0, MAX_RENT_INDEXES);
}

export function writeRentIndexes(db: Db, indexes: RentIndex[]): void {
  const value = JSON.stringify(indexes);
  db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
}

/**
 * Why the `valuation.rentIndex` a PATCH sets cannot be stored, or null. Only a choice in the body is checked, so a
 * stored one that a newer index has outgrown never blocks another change. The body has passed `readValuationPatch`.
 */
export function checkRentChoicePatch(
  db: Db,
  body: Record<string, unknown>,
  listing: { city: string; state: string | null; postalCode: string | null },
): string | null {
  const patch = body.valuation;
  if (!patch || typeof patch !== "object") return null;
  const choice = parseValuation(JSON.stringify(patch)).rentIndex;
  if (!choice) return null;
  const place: RentIndexPlace = { city: listing.city, state: listing.state as StateId | null, postalCode: listing.postalCode };
  return checkRentIndexChoice(readRentIndexes(db), place, choice);
}
