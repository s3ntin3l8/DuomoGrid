/** Reading and writing `listing_events`, for the routes and the MCP tools. The input rules are `src/domain/events.ts`. */
import { and, eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listingEvents, listings } from "../db/schema.js";
import { isOver, portalDeadline, sortEvents, type EventFields, type ListingEvent, type StoredEvent } from "../domain/events.js";
import { now as today } from "./clock.js";

type DbInstance = ReturnType<typeof getDb>;

/** Every event the household entered, of every listing or of one, in order. */
export function readEvents(db: DbInstance, listingId?: string): ListingEvent[] {
  const query = db.select().from(listingEvents);
  const rows = listingId ? query.where(eq(listingEvents.listingId, listingId)).all() : query.all();
  return sortEvents((rows as StoredEvent[]).map((row): ListingEvent => ({ ...row, origin: "user" })));
}

/** One entry of one listing. Undefined for another listing's entry. */
export function findEvent(db: DbInstance, listingId: string, eventId: string): StoredEvent | undefined {
  return db
    .select()
    .from(listingEvents)
    .where(and(eq(listingEvents.id, eventId), eq(listingEvents.listingId, listingId)))
    .all()[0] as StoredEvent | undefined;
}

export function insertEvent(db: DbInstance, listingId: string, fields: EventFields): StoredEvent {
  const now = today().toISOString();
  const event: StoredEvent = { id: crypto.randomUUID(), listingId, ...fields, createdAt: now, updatedAt: now };
  db.insert(listingEvents).values(event).run();
  return event;
}

export function updateEvent(db: DbInstance, current: StoredEvent, fields: EventFields): StoredEvent {
  const event: StoredEvent = { ...current, ...fields, updatedAt: today().toISOString() };
  db.update(listingEvents).set(event).where(eq(listingEvents.id, current.id)).run();
  return event;
}

/** What is not over at `since`, of every listing, the portals' deadlines among it, each with its listing's name. */
export function upcomingEvents(db: DbInstance, since: Date) {
  const rows = db
    .select({
      id: listings.id,
      title: listings.title,
      city: listings.city,
      street: listings.street,
      applicationDeadline: listings.applicationDeadline,
      createdAt: listings.createdAt,
      updatedAt: listings.updatedAt,
    })
    .from(listings)
    .all();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const portal = rows.map(portalDeadline).filter((event) => event != null);
  return sortEvents([...readEvents(db), ...portal])
    .filter((event) => !isOver(event, since))
    .map((event) => {
      const listing = byId.get(event.listingId);
      return {
        ...event,
        listingTitle: listing?.title ?? "",
        city: listing?.city ?? "",
        street: listing?.street ?? null,
      };
    });
}
