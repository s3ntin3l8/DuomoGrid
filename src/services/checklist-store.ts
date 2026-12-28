/**
 * Reading a listing's viewing checklist and writing a batch of changes to it, for the routes and the agent tools.
 * The questions and the rules for one entry are in `src/domain/viewing-checklist.ts`.
 */
import { eq, sql } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { checklistItems, type listings } from "../db/schema.js";
import type { analyze } from "../domain/analyze.js";
import { buildDueDiligenceInquiry } from "../domain/inquiry.js";
import type { ListingInput } from "../domain/types.js";
import {
  checklistQuestions,
  isChecklistKey,
  mergeChecklist,
  readChecklistChange,
  type ChecklistChange,
  type ChecklistItem,
} from "../domain/viewing-checklist.js";
import { now as today } from "./clock.js";
import { createListingPresenter } from "./listing-view.js";

type Db = ReturnType<typeof getDb>;
type Row = typeof listings.$inferSelect;
type StoredRow = typeof checklistItems.$inferSelect;

export const MAX_BATCH_ENTRIES = 50;

/** The stored rows of one listing, in the order they were written first. */
export function checklistRows(db: Db, listingId: string): StoredRow[] {
  return db.select().from(checklistItems).where(eq(checklistItems.listingId, listingId)).orderBy(sql`rowid`).all();
}

/** The merged checklist of a listing. */
export function readChecklist(db: Db, row: Row): ChecklistItem[] {
  // The questions read no lookup flag.
  const presenter = createListingPresenter(db, {});
  const ctx = presenter.context();
  const presented = presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions, "findings");
  const listing = presented.listing as ListingInput;
  // The same items the agent's inquiry is drafted from.
  const inquiry = buildDueDiligenceInquiry({
    listing,
    analysis: presented.analysis as ReturnType<typeof analyze>,
    findings: presented.descriptionFindings,
  });
  const asked = checklistQuestions(listing, inquiry.checklist.map((item) => item.key));
  return mergeChecklist(asked, checklistRows(db, row.id));
}

/** An answer's question: a standard one by `key`, else an entry of one's own by `itemId`. `stored` is its row. */
export type BatchAnswer = { key: string | null; itemId: string | null; change: ChecklistChange; stored: StoredRow | null };
export type BatchAdd = ChecklistChange & { text: string };
export type ChecklistBatch = { answers: BatchAnswer[]; add: BatchAdd[]; remove: string[] };

type Read = { ok: true; batch: ChecklistBatch } | { ok: false; error: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

const unknownField = (value: Record<string, unknown>, known: string[]) => Object.keys(value).find((key) => !known.includes(key));

/** Checks a whole batch against the listing's rows and writes nothing. One refused entry refuses all. */
export function readChecklistBatch(db: Db, listingId: string, body: unknown, allowRemove: boolean): Read {
  const refused = (error: string): Read => ({ ok: false, error });
  if (!isObject(body)) return refused("Send an object.");
  const lists = allowRemove ? ["answers", "add", "remove"] : ["answers", "add"];
  const extra = unknownField(body, lists);
  if (extra !== undefined) return refused(`Unknown field "${extra}". Send ${lists.join(", ")}.`);
  const notList = lists.find((name) => body[name] !== undefined && !Array.isArray(body[name]));
  if (notList) return refused(`${notList} must be a list.`);
  const { answers = [], add = [], remove = [] } = body as { answers?: unknown[]; add?: unknown[]; remove?: unknown[] };
  const count = answers.length + add.length + remove.length;
  if (count === 0) return refused("Nothing to change.");
  if (count > MAX_BATCH_ENTRIES) return refused(`At most ${MAX_BATCH_ENTRIES} entries in one request.`);

  const rows = checklistRows(db, listingId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byKey = new Map(rows.flatMap((row) => (row.key == null ? [] : [[row.key, row] as const])));
  const batch: ChecklistBatch = { answers: [], add: [], remove: [] };

  for (const entry of answers) {
    if (!isObject(entry)) return refused("Every answer must be an object.");
    const { key, id } = entry;
    // A model often sends null for the one it does not use.
    if ((key == null) === (id == null)) return refused("Every answer needs either a key or an id.");
    const name = String(key ?? id);
    let stored: StoredRow | null;
    if (key != null) {
      if (typeof key !== "string" || !isChecklistKey(key)) return refused(`Unknown checklist key "${name}".`);
      stored = byKey.get(key) ?? null;
    } else {
      stored = byId.get(name) ?? null;
      if (!stored) return refused(`The listing has no checklist entry "${name}".`);
    }
    const unknown = unknownField(entry, ["key", "id", "state", "note"]);
    if (unknown !== undefined) return refused(`${name}: an answer takes no "${unknown}".`);
    const parsed = readChecklistChange(entry, false);
    if (!parsed.ok) return refused(`${name}: ${parsed.error}`);
    const questionKey = stored ? stored.key : (key as string);
    batch.answers.push({ key: questionKey, itemId: stored?.id ?? null, change: parsed.change, stored });
  }

  for (const entry of add) {
    if (!isObject(entry) || typeof entry.text !== "string") return refused("Every new entry needs a text.");
    const name = `"${entry.text.slice(0, 60)}"`;
    const unknown = unknownField(entry, ["text", "state", "note"]);
    if (unknown !== undefined) return refused(`${name}: a new entry takes no "${unknown}".`);
    const parsed = readChecklistChange(entry, true);
    if (!parsed.ok) return refused(`${name}: ${parsed.error}`);
    batch.add.push(parsed.change as BatchAdd);
  }

  for (const id of remove) {
    const stored = typeof id === "string" ? byId.get(id) : undefined;
    if (!stored) return refused(`The listing has no checklist entry "${String(id)}".`);
    if (stored.key != null) return refused(`"${stored.id}" is a standard question. Only entries of one's own can be removed.`);
    batch.remove.push(stored.id);
  }
  return { ok: true, batch };
}

type Written = { ok: true; items: ChecklistItem[]; added: string[] } | { ok: false; error: string };

/** Writes a checked batch in one transaction and answers the whole checklist. `added` follows the order of `add`. */
export function writeChecklistBatch(db: Db, row: Row, body: unknown, allowRemove: boolean): Written {
  const read = readChecklistBatch(db, row.id, body, allowRemove);
  if (!read.ok) return read;
  const { answers, add, remove } = read.batch;
  const updatedAt = today().toISOString();
  const added = db.transaction((tx) => {
    for (const { key, itemId, change } of answers) {
      if (key == null) {
        tx.update(checklistItems).set({ ...change, updatedAt }).where(eq(checklistItems.id, itemId!)).run();
      } else {
        tx.insert(checklistItems)
          .values({ id: crypto.randomUUID(), listingId: row.id, key, ...change, updatedAt })
          .onConflictDoUpdate({ target: [checklistItems.listingId, checklistItems.key], set: { ...change, updatedAt } })
          .run();
      }
    }
    const ids = add.map((entry) => {
      const id = crypto.randomUUID();
      tx.insert(checklistItems).values({ id, listingId: row.id, ...entry, updatedAt }).run();
      return id;
    });
    for (const id of remove) tx.delete(checklistItems).where(eq(checklistItems.id, id)).run();
    return ids;
  });
  return { ok: true, items: readChecklist(db, row), added };
}
