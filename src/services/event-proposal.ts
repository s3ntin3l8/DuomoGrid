/**
 * Viewings and deadlines the assistant proposes and the owner applies. Like `listing-proposal.ts`, nothing here writes
 * to the database: a proposal is checked, kept for the length of one chat request and sent back with the answer.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings } from "../db/schema.js";
import { portalDeadline, readAgentEvent, type EventFields } from "../domain/events.js";
import { findEvent } from "./event-store.js";
import { MAX_SOURCE_NOTE, PROPOSAL_SOURCES, type ProposalSource } from "./listing-proposal.js";

type Db = ReturnType<typeof getDb>;
type Row = typeof listings.$inferSelect;

export const PORTAL_DEADLINE_ERROR = "This deadline comes from the listing and cannot be changed.";

/** Whether `eventId` names the deadline computed from what the listing states, which no table holds. */
export function isPortalDeadline(row: Row, eventId: string): boolean {
  return portalDeadline(row)?.id === eventId;
}

export type EventProposal = {
  id: string;
  listingId: string;
  /** The listing's title. */
  title: string;
  /** Null for a new entry. */
  eventId: string | null;
  before: EventFields | null;
  /** A valid body for `POST /listings/:id/events`, or for `PATCH` of `eventId`. */
  after: EventFields;
  source: ProposalSource;
  note: string;
};

/** `proposal` is null when the change would alter nothing. */
type Proposed = { ok: true; proposal: EventProposal | null } | { ok: false; error: string };

/** The fields in one order, so two can be compared as text. */
function fieldsOf({ kind, title, startsAt, allDay, durationMinutes, note }: EventFields): EventFields {
  return { kind, title, startsAt, allDay, durationMinutes, note };
}

/** `allowed` holds the listings the chat request named; `null` when it named none, which allows every listing. */
export function createEventProposalCollector(db: Db, allowed: ReadonlySet<string> | null) {
  // Keyed by the entry a change is for, or by the whole of a new one.
  const collected = new Map<string, EventProposal>();

  function propose(args: Record<string, unknown>): Proposed {
    const listingId = typeof args.listingId === "string" ? args.listingId.trim() : "";
    if (allowed && !allowed.has(listingId)) {
      return { ok: false, error: `Listing "${listingId}" is not part of this conversation. Propose only for: ${[...allowed].join(", ")}.` };
    }
    const row = db.select().from(listings).where(eq(listings.id, listingId)).all()[0];
    if (!row) return { ok: false, error: `Listing "${listingId}" not found.` };
    const source = PROPOSAL_SOURCES.find((item) => item === args.source);
    if (!source) return { ok: false, error: `source must be one of ${PROPOSAL_SOURCES.join(", ")}.` };
    const note = args.note ?? "";
    if (typeof note !== "string" || note.length > MAX_SOURCE_NOTE) {
      return { ok: false, error: `note must be text of at most ${MAX_SOURCE_NOTE} characters.` };
    }

    if (args.eventId !== undefined && args.eventId !== null && typeof args.eventId !== "string") {
      return { ok: false, error: "eventId must be the id of a stored entry." };
    }
    const eventId = typeof args.eventId === "string" ? args.eventId.trim() || null : null;
    let before: EventFields | null = null;
    if (eventId) {
      if (isPortalDeadline(row, eventId)) return { ok: false, error: PORTAL_DEADLINE_ERROR };
      const current = findEvent(db, listingId, eventId);
      if (!current) return { ok: false, error: "Event not found." };
      before = fieldsOf(current);
    }

    const parsed = readAgentEvent(args.event, before ?? undefined);
    if (!parsed.ok) return parsed;
    const after = fieldsOf(parsed.fields);
    const key = eventId ?? JSON.stringify([listingId, after]);
    if (before && JSON.stringify(before) === JSON.stringify(after)) {
      // Back to what is stored, so an earlier change of this entry is withdrawn too.
      collected.delete(key);
      return { ok: true, proposal: null };
    }
    const proposal = { id: collected.get(key)?.id ?? randomUUID(), listingId, title: row.title, eventId, before, after, source, note };
    collected.set(key, proposal);
    return { ok: true, proposal };
  }

  return {
    propose,
    list: (): EventProposal[] => [...collected.values()],
  };
}

export type EventProposalCollector = ReturnType<typeof createEventProposalCollector>;
