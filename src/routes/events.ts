import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { berlinDate, berlinDayStart, isOver, parseInstant, portalDeadline, readEvent, sortEvents, type ListingEvent, type StoredEvent } from "../domain/events.js";
import type { getDb } from "../db/client.js";
import { listingEvents, listings } from "../db/schema.js";
import { calendarFeedEnabled, createCalendarSecret, removeCalendarSecret } from "../services/calendar-feed.js";
import { now as today } from "../services/clock.js";

type DbInstance = ReturnType<typeof getDb>;

/** Every event the household entered, of every listing or of one, in order. */
export function readEvents(db: DbInstance, listingId?: string): ListingEvent[] {
  const query = db.select().from(listingEvents);
  const rows = listingId ? query.where(eq(listingEvents.listingId, listingId)).all() : query.all();
  return sortEvents((rows as StoredEvent[]).map((row): ListingEvent => ({ ...row, origin: "user" })));
}

export async function eventsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");
  installIngestGuard(app, "/events");

  const listingExists = (id: string) => app.db.select({ id: listings.id }).from(listings).where(eq(listings.id, id)).all().length > 0;

  const eventOf = (listingId: string, eventId: string) =>
    app.db
      .select()
      .from(listingEvents)
      .where(and(eq(listingEvents.id, eventId), eq(listingEvents.listingId, listingId)))
      .all()[0] as StoredEvent | undefined;

  app.post<{ Params: { id: string } }>("/listings/:id/events", async (request, reply) => {
    if (!listingExists(request.params.id)) return reply.code(404).send({ error: "Listing not found." });
    const parsed = readEvent(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const now = today().toISOString();
    const event: StoredEvent = {
      id: crypto.randomUUID(),
      listingId: request.params.id,
      ...parsed.fields,
      createdAt: now,
      updatedAt: now,
    };
    app.db.insert(listingEvents).values(event).run();
    return reply.code(201).send({ ...event, origin: "user" });
  });

  app.patch<{ Params: { id: string; eventId: string } }>("/listings/:id/events/:eventId", async (request, reply) => {
    const current = eventOf(request.params.id, request.params.eventId);
    if (!current) return reply.code(404).send({ error: "Event not found." });
    const parsed = readEvent(request.body, current);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const event: StoredEvent = { ...current, ...parsed.fields, updatedAt: today().toISOString() };
    app.db.update(listingEvents).set(event).where(eq(listingEvents.id, current.id)).run();
    return { ...event, origin: "user" };
  });

  app.delete<{ Params: { id: string; eventId: string } }>("/listings/:id/events/:eventId", async (request, reply) => {
    const current = eventOf(request.params.id, request.params.eventId);
    if (!current) return reply.code(404).send({ error: "Event not found." });
    app.db.delete(listingEvents).where(eq(listingEvents.id, current.id)).run();
    return { deleted: true };
  });

  // The address of the calendar feed (`routes/calendar.ts`). The secret is answered once, on creation.
  app.get("/events/feed", async () => ({ enabled: calendarFeedEnabled(app.db) }));

  app.post("/events/feed", async (_request, reply) => {
    const path = `/calendar/${createCalendarSecret(app.db)}.ics`;
    return reply.code(201).header("cache-control", "private, no-store").send({ path });
  });

  app.delete("/events/feed", async () => {
    removeCalendarSecret(app.db);
    return { enabled: false };
  });

  app.get<{ Querystring: { from?: unknown } }>("/events", async (request, reply) => {
    const raw = request.query.from;
    const from = raw === undefined ? berlinDayStart(berlinDate(today())).toISOString() : parseInstant(raw);
    if (!from) return reply.code(400).send({ error: "from must be a date and time with a time zone." });
    const since = new Date(from);
    const rows = app.db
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
    return sortEvents([...readEvents(app.db), ...portal])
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
  });
}
