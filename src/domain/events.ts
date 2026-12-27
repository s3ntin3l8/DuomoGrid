// Viewings and deadlines: the input rules, their order and when one is over. Pure, no database.

export const EVENT_KINDS = ["viewing", "deadline", "other"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export type StoredEvent = {
  id: string;
  listingId: string;
  kind: EventKind;
  title: string | null;
  /** A UTC ISO string for a timed event, `YYYY-MM-DD` for an all-day one. */
  startsAt: string;
  allDay: boolean;
  durationMinutes: number | null;
  note: string;
  createdAt: string;
  updatedAt: string;
};

/** `portal` is computed from what the listing states and cannot be changed. `user` is what the household entered. */
export type ListingEvent = StoredEvent & { origin: "user" | "portal" };

export type EventFields = Pick<ListingEvent, "kind" | "title" | "startsAt" | "allDay" | "durationMinutes" | "note">;

const TIME_ZONE = "Europe/Berlin";
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ZONED_INSTANT = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-](\d{2}):?(\d{2}))$/;

const berlinClock = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** The Berlin wall clock at `instant`, written as if it were UTC. */
function berlinWall(instant: number): number {
  const parts = new Map(berlinClock.formatToParts(instant).map((part) => [part.type, Number(part.value)]));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? 0;
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
}

/** The calendar day it is in Berlin at `instant`. */
export function berlinDate(instant: Date): string {
  return new Date(berlinWall(instant.getTime())).toISOString().slice(0, 10);
}

/** The Berlin day and time (`HH:MM`) of a stored event. An all-day one has no time. */
export function berlinParts(event: Pick<ListingEvent, "startsAt" | "allDay">): { date: string; time: string | null } {
  if (event.allDay) return { date: event.startsAt, time: null };
  const iso = new Date(berlinWall(Date.parse(event.startsAt))).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * The UTC instant of a Berlin date (`YYYY-MM-DD`) and time (`HH:MM`). Null for a time that does not exist, such as 02:30
 * on the day the clocks go forward. A time that comes twice, on the day they go back, is the first of the two.
 * `web/src/berlin.ts` copies this by hand.
 */
export function berlinInstant(date: string, time: string): string | null {
  if (!isCalendarDate(date) || !CLOCK_TIME.test(time)) return null;
  const wanted = Date.parse(`${date}T${time}:00Z`);
  const found = [-86_400_000, 86_400_000]
    .map((shift) => wanted - (berlinWall(wanted + shift) - (wanted + shift)))
    .filter((instant) => berlinWall(instant) === wanted);
  return found.length ? new Date(Math.min(...found)).toISOString() : null;
}

/** 00:00 in Berlin on `date`, or on the day `addDays` later. The clocks never change at midnight there. */
export function berlinDayStart(date: string, addDays = 0): Date {
  const wall = Date.parse(`${date}T00:00:00Z`) + addDays * 86_400_000;
  const offset = (instant: number) => berlinWall(instant) - instant;
  return new Date(wall - offset(wall - offset(wall)));
}

export function isCalendarDate(value: string): boolean {
  const match = DATE_ONLY.exec(value);
  if (!match || Number(match[1]) < 1900) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  // A day that does not exist rolls into the next month.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

/** A date and time that names its zone, as a UTC ISO string. Null for anything else. */
export function parseInstant(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = ZONED_INSTANT.exec(value);
  if (!match) return null;
  const [, date = "", hour, minute, second = "0", offsetHour = "0", offsetMinute = "0"] = match;
  if (!isCalendarDate(date)) return null;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  if (Number(offsetHour) > 23 || Number(offsetMinute) > 59) return null;
  const iso = new Date(value).toISOString();
  // A year past 9999 gets a sign and six digits, which would break the text order.
  return iso.length === 24 ? iso : null;
}

function startOf(event: Pick<ListingEvent, "startsAt" | "allDay">): number {
  return event.allDay ? berlinDayStart(event.startsAt).getTime() : Date.parse(event.startsAt);
}

/**
 * An all-day event is over once its day has ended in Berlin. A timed one is over once its
 * duration has passed, or, without a duration, once its start has.
 */
export function isOver(event: Pick<ListingEvent, "startsAt" | "allDay" | "durationMinutes">, now: Date): boolean {
  if (event.allDay) return now.getTime() >= berlinDayStart(event.startsAt, 1).getTime();
  return now.getTime() > Date.parse(event.startsAt) + (event.durationMinutes ?? 0) * 60_000;
}

/** Ascending by start. An all-day event starts with its Berlin day, so it leads that day. */
export function sortEvents<T extends ListingEvent>(events: readonly T[]): T[] {
  return [...events].sort(
    (a, b) => startOf(a) - startOf(b) || Number(b.allDay) - Number(a.allDay) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** The earliest event that is not yet over, from an already sorted list. */
export function nextEvent<T extends ListingEvent>(sorted: readonly T[], now: Date): T | null {
  return sorted.find((event) => !isOver(event, now)) ?? null;
}

type DeadlineSource = { id: string; applicationDeadline: string | null; createdAt: string; updatedAt: string };

/** The listing's application deadline as an all-day entry, or null when it states none. */
export function portalDeadline(listing: DeadlineSource): ListingEvent | null {
  if (!listing.applicationDeadline) return null;
  return {
    id: `portal-deadline-${listing.id}`,
    listingId: listing.id,
    kind: "deadline",
    title: null,
    startsAt: listing.applicationDeadline,
    allDay: true,
    durationMinutes: null,
    note: "",
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
    origin: "portal",
  };
}

/** A listing's entries with the portal's deadline among them, in order. */
export function withPortalDeadline(events: readonly ListingEvent[], listing: DeadlineSource): ListingEvent[] {
  const deadline = portalDeadline(listing);
  return deadline ? sortEvents([...events, deadline]) : [...events];
}

type Parsed = { ok: true; fields: EventFields } | { ok: false; error: string };

function fail(error: string): Parsed {
  return { ok: false, error };
}

/**
 * Read a create body, or a change on top of `current`. The result is checked as a whole, so a
 * change cannot leave a date that no longer fits `allDay`.
 */
export function readEvent(body: unknown, current?: EventFields): Parsed {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Send an event as a JSON object.");
  const input = body as Record<string, unknown>;
  const pick = (key: keyof EventFields, fallback: unknown) =>
    Object.prototype.hasOwnProperty.call(input, key) ? input[key] : (current?.[key] ?? fallback);

  const kind = pick("kind", undefined);
  if (!EVENT_KINDS.includes(kind as EventKind)) return fail("Kind must be viewing, deadline or other.");

  const title = pick("title", null);
  if (title !== null && typeof title !== "string") return fail("Title must be text.");
  const note = pick("note", "") ?? "";
  if (typeof note !== "string") return fail("Note must be text.");

  const allDay = pick("allDay", false);
  if (typeof allDay !== "boolean") return fail("allDay must be true or false.");

  const rawStart = pick("startsAt", undefined);
  let startsAt: string;
  if (allDay) {
    if (typeof rawStart !== "string" || !isCalendarDate(rawStart)) {
      return fail("An all-day event needs a date as YYYY-MM-DD.");
    }
    startsAt = rawStart;
  } else {
    const instant = parseInstant(rawStart);
    if (!instant) return fail("A timed event needs a date and time with a time zone.");
    startsAt = instant;
  }

  // A change to all-day drops the stored duration; only one sent along with it is refused.
  const durationMinutes =
    allDay && !Object.prototype.hasOwnProperty.call(input, "durationMinutes") ? null : pick("durationMinutes", null);
  if (durationMinutes !== null) {
    if (allDay) return fail("An all-day event has no duration.");
    if (!Number.isInteger(durationMinutes) || (durationMinutes as number) < 5 || (durationMinutes as number) > 1440) {
      return fail("Duration must be 5 to 1440 minutes, or empty.");
    }
  }

  return {
    ok: true,
    fields: {
      kind: kind as EventKind,
      title: title?.trim().slice(0, 120) || null,
      startsAt,
      allDay,
      durationMinutes: durationMinutes as number | null,
      note: note.slice(0, 1000),
    },
  };
}

const AGENT_KEYS = ["kind", "title", "date", "time", "durationMinutes", "note"];

/**
 * Read what an agent sends, `{ kind, title?, date, time?, durationMinutes?, note? }` with a Berlin date and wall-clock
 * time, so the server and not the model makes the instant. No time means all day. A change keeps every part that is not
 * sent, and `time: null` makes it all-day. The rest of the rules are `readEvent`'s.
 */
export function readAgentEvent(body: unknown, current?: EventFields): Parsed {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Send an event as a JSON object.");
  const input = body as Record<string, unknown>;
  const unknown = Object.keys(input).find((key) => !AGENT_KEYS.includes(key));
  if (unknown !== undefined) return fail(`An event has no field "${unknown}". Send ${AGENT_KEYS.join(", ")}.`);

  const stored = current ? berlinParts(current) : null;
  const date = Object.hasOwn(input, "date") ? input.date : stored?.date;
  if (typeof date !== "string" || !isCalendarDate(date)) return fail("An event needs a date as YYYY-MM-DD.");
  const time = Object.hasOwn(input, "time") ? input.time : (stored?.time ?? null);
  if (time !== null && (typeof time !== "string" || !CLOCK_TIME.test(time))) {
    return fail("Time must be HH:MM in Berlin, or null for all day.");
  }

  let startsAt = date;
  if (time !== null) {
    // An unmoved start stays as stored, also the second 02:30 of the night the clocks go back.
    const instant = current && date === stored?.date && time === stored.time ? current.startsAt : berlinInstant(date, time);
    if (!instant) return fail(`${time} on ${date} does not exist in Berlin, where the clocks go forward that night.`);
    startsAt = instant;
  }

  const { date: _date, time: _time, ...rest } = input;
  return readEvent({ ...rest, startsAt, allDay: time === null }, current);
}
