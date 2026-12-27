/** The tools for viewings and deadlines. `tools.ts` lists and dispatches them with the others. */
import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings } from "../db/schema.js";
import type { AgentToolDef } from "../domain/ai.js";
import { berlinDate, berlinDayStart, berlinParts, EVENT_KINDS, isCalendarDate, readAgentEvent, type StoredEvent } from "../domain/events.js";
import { now as today } from "../services/clock.js";
import { isPortalDeadline, PORTAL_DEADLINE_ERROR, type EventProposalCollector } from "../services/event-proposal.js";
import { findEvent, insertEvent, updateEvent, upcomingEvents } from "../services/event-store.js";
import { MAX_SOURCE_NOTE, PROPOSAL_SOURCES } from "../services/listing-proposal.js";

type DbInstance = ReturnType<typeof getDb>;
type ToolOutcome = { result: unknown; summary: string };

const EVENT_PROPERTIES = {
  kind: { type: "string", enum: [...EVENT_KINDS] },
  title: { type: ["string", "null"], description: "A short name, or null for none." },
  date: { type: "string", description: "The calendar day in Berlin, YYYY-MM-DD." },
  time: {
    type: ["string", "null"],
    description: "The wall-clock time in Berlin, HH:MM. Never convert it to another zone. Null or left out on a new entry means all day.",
  },
  durationMinutes: { type: ["integer", "null"], minimum: 5, maximum: 1440, description: "Only for an entry with a time." },
  note: { type: "string" },
};

const LISTING_ID = { type: "string", description: "The listing UUID." };

export const EVENT_READ_TOOLS: AgentToolDef[] = [
  {
    name: "list_events",
    description:
      "List the viewings and deadlines of all saved listings that are not over, deadlines stated by a portal (origin \"portal\") included, each with its Berlin date and time.",
    inputSchema: {
      type: "object",
      properties: { from: { type: "string", description: "First day, YYYY-MM-DD in Berlin. Today by default." } },
    },
  },
];

export const EVENT_WRITE_TOOLS: AgentToolDef[] = [
  {
    name: "add_event",
    description: "Save a new viewing, deadline or other date of a listing. Date and time are Berlin local time.",
    inputSchema: {
      type: "object",
      properties: { listingId: LISTING_ID, ...EVENT_PROPERTIES },
      required: ["listingId", "kind", "date"],
    },
  },
  {
    name: "update_event",
    description:
      "Change a saved viewing or deadline of a listing. Only the parts sent are changed; time: null makes it all day. A deadline from the portal cannot be changed.",
    inputSchema: {
      type: "object",
      properties: { listingId: LISTING_ID, eventId: { type: "string" }, ...EVENT_PROPERTIES },
      required: ["listingId", "eventId"],
    },
  },
];

/** Offered to the desk's chat only, as `propose_listing_update` is. */
export const PROPOSE_EVENT_TOOL: AgentToolDef = {
  name: "propose_event",
  description:
    "Propose a viewing or deadline for the user to apply, or with eventId a change to a stored one. Nothing is saved. Never invent a day or a time. A later proposal for the same eventId replaces the earlier one, so send all its changes together.",
  inputSchema: {
    type: "object",
    properties: {
      listingId: LISTING_ID,
      eventId: { type: "string", description: "The stored entry to change. Leave out for a new one." },
      event: {
        type: "object",
        description: "A new entry needs kind and date. A change holds only the parts to change.",
        properties: EVENT_PROPERTIES,
      },
      source: { type: "string", enum: [...PROPOSAL_SOURCES] },
      note: { type: "string", maxLength: MAX_SOURCE_NOTE, description: "Where the day and time are stated." },
    },
    required: ["listingId", "event", "source", "note"],
  },
};

function refused(error: string): ToolOutcome {
  return { result: { error }, summary: `Refused: ${error}` };
}

function saved(event: StoredEvent, verb: string): ToolOutcome {
  return { result: { ...event, origin: "user", ...berlinParts(event) }, summary: `${verb} a ${event.kind}` };
}

export function proposeEvent(collector: EventProposalCollector, args: Record<string, unknown>): ToolOutcome {
  const proposed = collector.propose(args);
  if (!proposed.ok) return { result: { error: proposed.error }, summary: `Refused proposal: ${proposed.error}` };
  const { proposal } = proposed;
  if (!proposal) return { result: { note: "Nothing would change: the entry already holds these values." }, summary: "Proposed no change" };
  return {
    result: { before: proposal.before && { ...proposal.before, ...berlinParts(proposal.before) }, after: { ...proposal.after, ...berlinParts(proposal.after) }, note: "Proposed, not saved. The user has to apply it." },
    summary: `Proposed a ${proposal.after.kind}`,
  };
}

/** Null for a name that is none of these tools. The caller has already refused writes in read-only mode. */
export function executeEventTool(db: DbInstance, name: string, args: Record<string, unknown>): ToolOutcome | null {
  if (name === "list_events") {
    const from = args.from ?? berlinDate(today());
    if (typeof from !== "string" || !isCalendarDate(from)) return refused("from must be a date as YYYY-MM-DD.");
    const events = upcomingEvents(db, berlinDayStart(from)).map((event) => ({ ...event, ...berlinParts(event) }));
    return { result: { count: events.length, events }, summary: `Listed ${events.length} viewing(s) and deadline(s)` };
  }
  if (name !== "add_event" && name !== "update_event") return null;

  const { listingId: rawListingId, eventId: rawEventId, ...input } = args;
  const listingId = String(rawListingId ?? "").trim();
  const row = db.select().from(listings).where(eq(listings.id, listingId)).all()[0];
  if (!row) return refused(`Listing "${listingId}" not found.`);

  if (name === "add_event") {
    // An id here would be a change sent to the wrong tool, which must not add a second entry.
    if (rawEventId !== undefined) return refused("add_event takes no eventId. Use update_event to change an entry.");
    const parsed = readAgentEvent(input);
    return parsed.ok ? saved(insertEvent(db, listingId, parsed.fields), "Added") : refused(parsed.error);
  }

  const eventId = String(rawEventId ?? "").trim();
  if (isPortalDeadline(row, eventId)) return refused(PORTAL_DEADLINE_ERROR);
  const current = findEvent(db, listingId, eventId);
  if (!current) return refused("Event not found.");
  const parsed = readAgentEvent(input, current);
  return parsed.ok ? saved(updateEvent(db, current, parsed.fields), "Changed") : refused(parsed.error);
}
