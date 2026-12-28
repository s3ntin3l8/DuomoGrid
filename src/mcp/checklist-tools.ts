/** The tools for the viewing checklist. `tools.ts` lists and dispatches them with the others. */
import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings } from "../db/schema.js";
import type { AgentToolDef } from "../domain/ai.js";
import { NOTE_MAX, TEXT_MAX } from "../domain/viewing-checklist.js";
import type { ChecklistProposalCollector } from "../services/checklist-proposal.js";
import { MAX_BATCH_ENTRIES, readChecklist, writeChecklistBatch } from "../services/checklist-store.js";
import { MAX_SOURCE_NOTE, PROPOSAL_SOURCES } from "../services/listing-proposal.js";

type DbInstance = ReturnType<typeof getDb>;
type ToolOutcome = { result: unknown; summary: string };

const LISTING_ID = { type: "string", description: "The listing UUID." };

const ANSWER_PROPERTIES = {
  state: { type: "string", enum: ["open", "ok", "problem"] },
  note: { type: "string", maxLength: NOTE_MAX, description: "Replaces the stored note. Left out, the stored note stays." },
};

const ENTRY_LISTS = {
  answers: {
    type: "array",
    maxItems: MAX_BATCH_ENTRIES,
    description: "Answers to questions of the checklist. Each names a standard question by key, or an entry of the household's own by id.",
    items: {
      type: "object",
      properties: { key: { type: "string" }, id: { type: "string" }, ...ANSWER_PROPERTIES },
    },
  },
  add: {
    type: "array",
    maxItems: MAX_BATCH_ENTRIES,
    description: "New entries of one's own, only for what no question asks.",
    items: {
      type: "object",
      properties: { text: { type: "string", maxLength: TEXT_MAX }, ...ANSWER_PROPERTIES },
      required: ["text"],
    },
  },
};

export const CHECKLIST_READ_TOOLS: AgentToolDef[] = [
  {
    name: "get_checklist",
    description:
      "Read a listing's viewing checklist: every question with its key, its answer (state and note) and the household's own entries with their id.",
    inputSchema: { type: "object", properties: { id: LISTING_ID }, required: ["id"] },
  },
];

export const CHECKLIST_WRITE_TOOLS: AgentToolDef[] = [
  {
    name: "update_checklist",
    description: `Save answers and new entries of a listing's viewing checklist, at most ${MAX_BATCH_ENTRIES} in all. Either everything is saved or nothing. A note replaces the stored one, so read the checklist first and keep what is there.`,
    inputSchema: { type: "object", properties: { id: LISTING_ID, ...ENTRY_LISTS }, required: ["id"] },
  },
];

/** Offered to the desk's chat only, as `propose_listing_update` is. */
export const PROPOSE_CHECKLIST_TOOL: AgentToolDef = {
  name: "propose_checklist",
  description:
    "Propose answers and new entries of a listing's viewing checklist for the user to apply. Nothing is saved. A note replaces the stored one, so keep what is there and add to it. A later proposal for the same question wins.",
  inputSchema: {
    type: "object",
    properties: {
      id: LISTING_ID,
      ...ENTRY_LISTS,
      sources: {
        type: "array",
        description: "One entry for every answer and every new entry.",
        items: {
          type: "object",
          properties: {
            entry: { type: "string", description: "The answer's key or id, or the new entry's text." },
            source: { type: "string", enum: [...PROPOSAL_SOURCES] },
            note: { type: "string", maxLength: MAX_SOURCE_NOTE, description: "Where this is stated." },
          },
          required: ["entry", "source", "note"],
        },
      },
    },
    required: ["id", "sources"],
  },
};

export function proposeChecklist(collector: ChecklistProposalCollector, args: Record<string, unknown>): ToolOutcome {
  const proposed = collector.propose(args);
  if (!proposed.ok) return { result: { error: proposed.error }, summary: `Refused proposal: ${proposed.error}` };
  const count = proposed.answers.length + proposed.add.length;
  return {
    result: {
      answers: proposed.answers,
      add: proposed.add,
      note: count ? "Proposed, not saved. The user has to apply it." : "Nothing would change: the checklist already holds these answers.",
    },
    summary: `Proposed ${count} checklist entr${count === 1 ? "y" : "ies"}`,
  };
}

/** Null for a name that is none of these tools. The caller has already refused writes in read-only mode. */
export function executeChecklistTool(db: DbInstance, name: string, args: Record<string, unknown>): ToolOutcome | null {
  if (name !== "get_checklist" && name !== "update_checklist") return null;
  const { id: rawId, ...body } = args;
  const id = String(rawId ?? "").trim();
  const row = db.select().from(listings).where(eq(listings.id, id)).all()[0];
  const refused = (error: string): ToolOutcome => ({ result: { error }, summary: `Refused: ${error}` });
  if (!row) return refused(`Listing "${id}" not found.`);

  if (name === "get_checklist") {
    const items = readChecklist(db, row);
    return { result: { items }, summary: `Read the checklist of "${row.title}"` };
  }
  const written = writeChecklistBatch(db, row, body, false);
  if (!written.ok) return refused(written.error);
  return { result: { items: written.items, added: written.added }, summary: `Updated the checklist of "${row.title}"` };
}
