import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { settings } from "../db/schema.js";
import { normalizePlaces, type Place } from "../domain/places.js";

const KEY = "places";

export function readPlaces(db: ReturnType<typeof getDb>): Place[] {
  const row = db.select().from(settings).where(eq(settings.key, KEY)).all()[0];
  if (!row) return [];
  try {
    return normalizePlaces(JSON.parse(row.value));
  } catch {
    return [];
  }
}

export function writePlaces(db: ReturnType<typeof getDb>, places: Place[]): void {
  const value = JSON.stringify(places);
  db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
}
