import type { UpcomingEvent } from "./api";
import { berlinInputs, daysUntil, eventDay } from "./berlin";
import { t } from "./i18n";
import { formatRoute } from "./route";
import "./upcoming.css";

function dayTitle(event: UpcomingEvent, now: number): string {
  const days = daysUntil(event, now);
  if (days === 0) return t("upcoming.today");
  if (days === 1) return t("upcoming.tomorrow");
  // The day is already Berlin's, so no zone may move it.
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${eventDay(event)}T00:00:00Z`));
}

/** Every coming viewing and deadline, by day. */
export function Upcoming({ events, failed }: { events: UpcomingEvent[] | null; failed: boolean }) {
  const now = Date.now();
  const days = new Map<string, UpcomingEvent[]>();
  for (const event of events ?? []) {
    const day = eventDay(event);
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  return (
    <section className="up">
      <h1 className="mark">{t("upcoming.title")}</h1>
      {failed ? <p className="error">{t("upcoming.failed")}</p> : null}
      {events === null && !failed ? <p className="meta">{t("events.loading")}</p> : null}
      {events?.length === 0 ? <p className="meta">{t("upcoming.none")}</p> : null}
      {[...days].map(([day, entries]) => (
        <div key={day} className="up-day">
          <h2>{dayTitle(entries[0]!, now)}</h2>
          <ul>
            {entries.map((event) => (
              <li key={event.id} className="ui-card up-item">
                <a className="up-open" href={formatRoute({ screen: "listing", id: event.listingId, tab: "visit" })}>
                  <span className="up-time">{event.allDay ? t("events.allDay") : berlinInputs(event.startsAt).time}</span>
                  <span className="up-text">
                    <strong>{event.title || t(`event.${event.kind}`)}</strong>
                    <span>{event.listingTitle}</span>
                    <small>{[event.street, event.city].filter(Boolean).join(", ")}</small>
                    {event.note ? <small>{event.note}</small> : null}
                  </span>
                </a>
                {event.kind === "viewing" && event.street ? (
                  <a
                    className="up-map"
                    href={`https://www.openstreetmap.org/search?query=${encodeURIComponent([event.street, event.city].filter(Boolean).join(", "))}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("upcoming.map")}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
