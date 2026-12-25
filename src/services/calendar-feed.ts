import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { settings } from "../db/schema.js";

type DbInstance = ReturnType<typeof getDb>;

// The feed's secret. Only its SHA-256 is kept, so the address cannot be read back from the database.
const KEY = "calendarFeed";

const digest = (secret: string) => createHash("sha256").update(secret).digest();

const storedHash = (db: DbInstance) => db.select().from(settings).where(eq(settings.key, KEY)).all()[0]?.value;

export function calendarFeedEnabled(db: DbInstance): boolean {
  return storedHash(db) !== undefined;
}

/** A new secret, which replaces any earlier one. This is the only time it is known. */
export function createCalendarSecret(db: DbInstance): string {
  const secret = randomBytes(32).toString("base64url");
  const value = digest(secret).toString("hex");
  db.insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
  return secret;
}

export function removeCalendarSecret(db: DbInstance): void {
  db.delete(settings).where(eq(settings.key, KEY)).run();
}

export function isCalendarSecret(db: DbInstance, candidate: string): boolean {
  const stored = storedHash(db);
  if (stored === undefined) return false;
  const expected = Buffer.from(stored, "hex");
  const actual = digest(candidate);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
