import { eq, sql } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { settings } from "../db/schema.js";

/**
 * One counter for the household, raised by every write that changes `reactions` or `comments`, so that a desk can
 * tell which of two answers is newer. Deleting a whole listing does not raise it: its row disappears with it.
 */
const KEY = "opinionRevision";

/** Also a transaction of it. */
type Db = Pick<ReturnType<typeof getDb>, "select" | "insert">;

export function readOpinionRevision(db: Db): number {
  return Number(db.select().from(settings).where(eq(settings.key, KEY)).get()?.value ?? 0);
}

/** Call it in the transaction of the write it counts. */
export function bumpOpinionRevision(db: Db): number {
  const stored = db
    .insert(settings)
    .values({ key: KEY, value: "1" })
    .onConflictDoUpdate({ target: settings.key, set: { value: sql`cast(${settings.value} as integer) + 1` } })
    .returning({ value: settings.value })
    .get();
  return Number(stored.value);
}
