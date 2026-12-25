// The calendar feed as iCalendar text (RFC 5545). Pure, no database.

import type { EventKind, ListingEvent } from "./events.js";

/** One event with what the feed may show of its listing. Nothing else of the listing reaches the text. */
export type CalendarEvent = Pick<ListingEvent, "id" | "kind" | "title" | "startsAt" | "allDay" | "durationMinutes" | "note" | "updatedAt"> & {
  listingTitle: string;
  street: string | null;
  city: string;
};

const LINE_OCTETS = 75;
const VIEWING_MINUTES = 60;
const LABELS: Record<EventKind, string> = { viewing: "Viewing", deadline: "Deadline", other: "Appointment" };
const ALARMS: Record<EventKind, string | null> = { viewing: "-PT2H", deadline: "-P2D", other: null };

/** A TEXT value: backslash, semicolon, comma and line breaks are escaped, other control characters are dropped. */
export function escapeText(value: string): string {
  return (
    value
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r\n|\r|\n/g, "\\n")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
  );
}

/** Lines of at most 75 octets, a continuation starting with a space. A character is never split. */
export function foldLine(line: string): string {
  let folded = "";
  let octets = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (octets + size > LINE_OCTETS) {
      folded += "\r\n ";
      octets = 1;
    }
    folded += char;
    octets += size;
  }
  return folded;
}

const utcStamp = (instant: number) => new Date(instant).toISOString().replace(/[-:]|\.\d{3}/g, "");
const dateValue = (date: string) => date.replace(/-/g, "");
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

function times(event: CalendarEvent): string[] {
  if (event.allDay) {
    return [`DTSTART;VALUE=DATE:${dateValue(event.startsAt)}`, `DTEND;VALUE=DATE:${dateValue(nextDay(event.startsAt))}`];
  }
  const start = Date.parse(event.startsAt);
  const minutes = event.durationMinutes ?? (event.kind === "viewing" ? VIEWING_MINUTES : null);
  const lines = [`DTSTART:${utcStamp(start)}`];
  if (minutes !== null) lines.push(`DTEND:${utcStamp(start + minutes * 60_000)}`);
  return lines;
}

function eventLines(event: CalendarEvent): string[] {
  const summary = escapeText(`${LABELS[event.kind]}: ${[event.title, event.listingTitle].filter(Boolean).join(" · ")}`);
  const location = [event.street, event.city].filter(Boolean).join(", ");
  const alarm = ALARMS[event.kind];
  return [
    "BEGIN:VEVENT",
    `UID:${event.id}@duomogrid`,
    // Without a METHOD this is when the entry was last changed.
    `DTSTAMP:${utcStamp(Date.parse(event.updatedAt))}`,
    ...times(event),
    `SUMMARY:${summary}`,
    ...(location ? [`LOCATION:${escapeText(location)}`] : []),
    ...(event.note ? [`DESCRIPTION:${escapeText(event.note)}`] : []),
    ...(alarm ? ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${summary}`, `TRIGGER:${alarm}`, "END:VALARM"] : []),
    "END:VEVENT",
  ];
}

export function buildCalendar(events: readonly CalendarEvent[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DuomoGrid//Viewings//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:DuomoGrid",
    ...events.flatMap(eventLines),
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${foldLine(line)}\r\n`).join("");
}
