/**
 * The desk shows and reads every viewing and deadline in Europe/Berlin, whatever zone the device is in. The server's
 * rules (`src/domain/events.ts`) are copied here by hand, as the desk does not import the server.
 */
const ZONE = "Europe/Berlin";
const DAY = 86_400_000;

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** The Berlin wall clock at `instant`, written as if it were UTC. */
function wall(instant: number): number {
  const parts = new Map(clock.formatToParts(instant).map((part) => [part.type, Number(part.value)]));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? 0;
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
}

/** The day (`YYYY-MM-DD`) and time (`HH:MM`) it is in Berlin at `instant`, as the native inputs take them. */
export function berlinInputs(instant: string | number): { date: string; time: string } {
  const iso = new Date(wall(new Date(instant).getTime())).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/**
 * The UTC instant of a Berlin date and time. Null for a time that does not exist, such as 02:30 on the day the clocks
 * go forward. A time that comes twice, on the day they go back, is the first of the two.
 */
export function berlinInstant(date: string, time: string): string | null {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(wanted)) return null;
  const found = [-DAY, DAY]
    .map((shift) => wanted - (wall(wanted + shift) - (wanted + shift)))
    .filter((instant) => wall(instant) === wanted);
  return found.length ? new Date(Math.min(...found)).toISOString() : null;
}

type Timing = { startsAt: string; allDay: boolean };

/** The Berlin day an event is on. An all-day date is a calendar day and is never moved to another zone. */
export function eventDay(event: Timing): string {
  return event.allDay ? event.startsAt : berlinInputs(event.startsAt).date;
}

/** Calendar days from the day it is in Berlin at `now` to the day of the event. */
export function daysUntil(event: Timing, now: number): number {
  return Math.round((Date.parse(eventDay(event)) - Date.parse(berlinInputs(now).date)) / DAY);
}

export function isOver(event: Timing & { durationMinutes: number | null }, now: number): boolean {
  if (event.allDay) return daysUntil(event, now) < 0;
  return now > Date.parse(event.startsAt) + (event.durationMinutes ?? 0) * 60_000;
}

/** The server's order: by start, and an all-day event leads its day. */
export function sortEvents<T extends Timing>(events: readonly T[]): T[] {
  const start = (event: Timing) =>
    event.allDay ? Date.parse(berlinInstant(event.startsAt, "00:00") ?? event.startsAt) : Date.parse(event.startsAt);
  return [...events].sort((a, b) => start(a) - start(b) || Number(b.allDay) - Number(a.allDay));
}
