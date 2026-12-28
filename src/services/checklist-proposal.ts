/**
 * Answers to the viewing checklist the assistant proposes and the owner applies. Like `listing-proposal.ts`, nothing
 * here writes to the database: a proposal is checked, kept for the length of one chat request and sent back with the
 * answer.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings } from "../db/schema.js";
import { checklistItem, type ChecklistChange, type ChecklistState } from "../domain/viewing-checklist.js";
import { MAX_BATCH_ENTRIES, readChecklistBatch, type BatchAnswer } from "./checklist-store.js";
import { MAX_SOURCE_NOTE, PROPOSAL_SOURCES, type ProposalSource } from "./listing-proposal.js";

type Db = ReturnType<typeof getDb>;

type Answer = { state: ChecklistState; note: string };
type Sourced = { source: ProposalSource; note: string };

export type ChecklistProposalAnswer = Sourced & {
  /** Null for an entry of one's own. */
  key: string | null;
  /** Null for a standard question nobody has touched. */
  itemId: string | null;
  text: string;
  before: Answer;
  after: Answer;
};

export type ChecklistProposalAdd = Answer & { text: string; source: ProposalSource; sourceNote: string };

export type ChecklistProposal = {
  id: string;
  listingId: string;
  /** The listing's title. */
  title: string;
  answers: ChecklistProposalAnswer[];
  add: ChecklistProposalAdd[];
};

type Proposed =
  | { ok: true; answers: ChecklistProposalAnswer[]; add: ChecklistProposalAdd[] }
  | { ok: false; error: string };

type Collected = {
  id: string;
  title: string;
  // Keyed by the question's key or the entry's id.
  answers: Map<string, { change: ChecklistChange; proposal: ChecklistProposalAnswer }>;
  // Keyed by the text, so a repeated call does not add an entry twice.
  add: Map<string, ChecklistProposalAdd>;
};

function readSources(value: unknown): { ok: true; sources: Map<string, Sourced> } | { ok: false; error: string } {
  if (!Array.isArray(value)) return { ok: false, error: "sources must be a list of { entry, source, note }." };
  const sources = new Map<string, Sourced>();
  for (const item of value) {
    const { entry, source: given, note } = (item ?? {}) as Record<string, unknown>;
    if (typeof entry !== "string" || !entry.trim()) return { ok: false, error: "Every source needs an entry." };
    const source = PROPOSAL_SOURCES.find((known) => known === given);
    if (!source) return { ok: false, error: `The source of ${entry} must be one of ${PROPOSAL_SOURCES.join(", ")}.` };
    if (typeof note !== "string" || !note.trim() || note.length > MAX_SOURCE_NOTE) {
      return { ok: false, error: `The note on ${entry} must be text of 1 to ${MAX_SOURCE_NOTE} characters.` };
    }
    sources.set(entry.trim(), { source, note });
  }
  return { ok: true, sources };
}

/** The question as stored now. */
function current({ key, stored }: BatchAnswer): { text: string } & Answer {
  const { text, state, note } = checklistItem(stored ?? { id: "", key, text: null, state: "open", note: "", updatedAt: "" });
  return { text, state, note };
}

/** `allowed` holds the listings the chat request named; `null` when it named none, which allows every listing. */
export function createChecklistProposalCollector(db: Db, allowed: ReadonlySet<string> | null) {
  const byListing = new Map<string, Collected>();

  function propose(args: Record<string, unknown>): Proposed {
    const { id: rawId, sources: rawSources, ...body } = args;
    const listingId = typeof rawId === "string" ? rawId.trim() : "";
    if (allowed && !allowed.has(listingId)) {
      return { ok: false, error: `Listing "${listingId}" is not part of this conversation. Propose only for: ${[...allowed].join(", ")}.` };
    }
    const row = db.select().from(listings).where(eq(listings.id, listingId)).all()[0];
    if (!row) return { ok: false, error: `Listing "${listingId}" not found.` };
    const read = readChecklistBatch(db, listingId, body, false);
    if (!read.ok) return read;
    const sourced = readSources(rawSources);
    if (!sourced.ok) return sourced;

    const earlier = byListing.get(listingId);
    const answers = new Map(earlier?.answers);
    const add = new Map(earlier?.add);
    const missing = (name: string): Proposed => ({ ok: false, error: `${name} has no source. Give one in sources for every entry.` });

    for (const answer of read.batch.answers) {
      // As the caller named it, by key or by id.
      const source = sourced.sources.get(answer.key ?? "") ?? (answer.itemId ? sourced.sources.get(answer.itemId) : undefined);
      const target = (answer.key ?? answer.itemId)!;
      if (!source) return missing(target);
      const { text, ...before } = current(answer);
      const change = { ...answers.get(target)?.change, ...answer.change };
      const after = { state: change.state ?? before.state, note: change.note ?? before.note };
      // Back to what is stored, so an earlier answer to this question is withdrawn too.
      if (after.state === before.state && after.note === before.note) answers.delete(target);
      else answers.set(target, { change, proposal: { key: answer.key, itemId: answer.itemId, text, before, after, ...source } });
    }

    for (const { text, state = "open", note = "" } of read.batch.add) {
      const source = sourced.sources.get(text);
      if (!source) return missing(`"${text}"`);
      add.set(text, { text, state, note, source: source.source, sourceNote: source.note });
    }

    // The desk applies a proposal in one batch.
    if (answers.size + add.size > MAX_BATCH_ENTRIES) {
      return { ok: false, error: `A proposal holds at most ${MAX_BATCH_ENTRIES} entries for one listing.` };
    }
    const collected = { id: earlier?.id ?? randomUUID(), title: row.title, answers, add };
    byListing.set(listingId, collected);
    return { ok: true, answers: [...answers.values()].map((item) => item.proposal), add: [...add.values()] };
  }

  return {
    propose,
    list: (): ChecklistProposal[] =>
      [...byListing].flatMap(([listingId, { id, title, answers, add }]) =>
        answers.size + add.size
          ? [{ id, listingId, title, answers: [...answers.values()].map((item) => item.proposal), add: [...add.values()] }]
          : [],
      ),
  };
}

export type ChecklistProposalCollector = ReturnType<typeof createChecklistProposalCollector>;
