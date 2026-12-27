import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { berlinDate, berlinDayStart, parseInstant, readEvent } from "../domain/events.js";
import { listingEvents, listings } from "../db/schema.js";
import { calendarFeedEnabled, createCalendarSecret, removeCalendarSecret } from "../services/calendar-feed.js";
import { now as today } from "../services/clock.js";
import { findEvent, insertEvent, updateEvent, upcomingEvents } from "../services/event-store.js";

export async function eventsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");
  installIngestGuard(app, "/events");

  const listingExists = (id: string) => app.db.select({ id: listings.id }).from(listings).where(eq(listings.id, id)).all().length > 0;

  app.post<{ Params: { id: string } }>("/listings/:id/events", async (request, reply) => {
    if (!listingExists(request.params.id)) return reply.code(404).send({ error: "Listing not found." });
    const parsed = readEvent(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const event = insertEvent(app.db, request.params.id, parsed.fields);
    return reply.code(201).send({ ...event, origin: "user" });
  });

  app.patch<{ Params: { id: string; eventId: string } }>("/listings/:id/events/:eventId", async (request, reply) => {
    const current = findEvent(app.db, request.params.id, request.params.eventId);
    if (!current) return reply.code(404).send({ error: "Event not found." });
    const parsed = readEvent(request.body, current);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    return { ...updateEvent(app.db, current, parsed.fields), origin: "user" };
  });

  app.delete<{ Params: { id: string; eventId: string } }>("/listings/:id/events/:eventId", async (request, reply) => {
    const current = findEvent(app.db, request.params.id, request.params.eventId);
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
    return upcomingEvents(app.db, new Date(from));
  });
}
