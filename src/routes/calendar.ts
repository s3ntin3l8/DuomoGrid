import type { FastifyInstance } from "fastify";
import { berlinDate, berlinDayStart, isOver } from "../domain/events.js";
import { buildCalendar } from "../domain/ical.js";
import { listings } from "../db/schema.js";
import { isCalendarSecret } from "../services/calendar-feed.js";
import { now as today } from "../services/clock.js";
import { readEvents } from "../services/event-store.js";

const PAST_DAYS = 30;

/**
 * The calendar feed. No ingest guard on purpose: a calendar app cannot send a token, so the secret in
 * the address is the key. It opens this one read and nothing else.
 */
export async function calendarRoute(app: FastifyInstance) {
  app.get<{ Params: { secret: string } }>("/calendar/:secret.ics", async (request, reply) => {
    reply.header("cache-control", "private, no-store");
    if (!isCalendarSecret(app.db, request.params.secret)) return reply.code(404).send({ error: "Not found." });
    const since = berlinDayStart(berlinDate(today()), -PAST_DAYS);
    const places = app.db
      .select({ id: listings.id, title: listings.title, street: listings.street, city: listings.city })
      .from(listings)
      .all();
    const byId = new Map(places.map((place) => [place.id, place]));
    const events = readEvents(app.db)
      .filter((event) => !isOver(event, since))
      .map((event) => {
        const place = byId.get(event.listingId);
        return { ...event, listingTitle: place?.title ?? "", street: place?.street ?? null, city: place?.city ?? "" };
      });
    return reply.type("text/calendar; charset=utf-8").send(buildCalendar(events));
  });
}
