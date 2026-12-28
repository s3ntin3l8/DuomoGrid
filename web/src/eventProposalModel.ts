/**
 * What a proposed change of a viewing or deadline alters, what the entry holds by now, and the request bodies that
 * apply and undo it. Pure, so the card only draws.
 */
import type { EventInput, EventProposalFields } from "./api";
import { daysUntil } from "./berlin";

/** `when` is the day and the time together: the server reads `startsAt` by `allDay`. */
export type EventPart = "kind" | "title" | "when" | "durationMinutes" | "note";

const PARTS: Record<EventPart, (keyof EventProposalFields)[]> = {
  kind: ["kind"],
  title: ["title"],
  when: ["startsAt", "allDay"],
  durationMinutes: ["durationMinutes"],
  note: ["note"],
};

const differs = (part: EventPart, a: EventProposalFields, b: EventProposalFields) =>
  PARTS[part].some((key) => (a[key] || null) !== (b[key] || null));

/** The parts to show: those the proposal changes, and those changed on the entry since it was made. */
export function eventParts(before: EventProposalFields, after: EventProposalFields, now: EventProposalFields) {
  return (Object.keys(PARTS) as EventPart[])
    .map((part) => ({ part, proposed: differs(part, before, after), since: differs(part, before, now) }))
    .filter(({ proposed, since }) => proposed || since);
}

/**
 * The body that applies only what the proposal changes, so that a later change of anything else stays, and the body
 * that puts back what the entry holds now.
 */
export function eventBodies(before: EventProposalFields, after: EventProposalFields, now: EventProposalFields) {
  const body: Record<string, unknown> = {};
  const back: Record<string, unknown> = {};
  for (const { part, proposed } of eventParts(before, after, now)) {
    if (!proposed) continue;
    for (const key of PARTS[part]) {
      body[key] = after[key];
      back[key] = now[key];
    }
    // The server drops the duration of an entry that becomes all-day.
    if (part === "when") back.durationMinutes = now.durationMinutes;
  }
  return { body: body as Partial<EventInput>, back: back as Partial<EventInput> };
}

/** A day before today, or a time that has passed. */
export function startsInPast(event: EventProposalFields, now: number): boolean {
  return event.allDay ? daysUntil(event, now) < 0 : Date.parse(event.startsAt) < now;
}
