import { and, asc, desc, eq, inArray, max } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { aiConversations, aiMessages, listings, people } from "../db/schema.js";
import { now } from "./clock.js";

/** How many conversations the list carries. */
const LIST_MAX = 100;
const TITLE_MAX = 80;

type Db = ReturnType<typeof getDb>;

export type ScopeKind = "listing" | "compare" | "portfolio";
export type ToolSummary = { name: string; summary: string };

/** What a question was about. */
export type ConversationScope = { scope: ScopeKind; listingIds: string[] };

/** The first question, cut at a word to at most 80 characters. */
export function titleOf(question: string): string {
  const characters = [...question.replace(/\s+/g, " ").trim()];
  if (characters.length <= TITLE_MAX) return characters.join("");
  // One character more, so that a word ending exactly at the limit is kept.
  const head = characters.slice(0, TITLE_MAX + 1).join("");
  const space = head.lastIndexOf(" ");
  return space > 0 ? head.slice(0, space) : characters.slice(0, TITLE_MAX).join("");
}

const own = (id: string, personId: string) => and(eq(aiConversations.id, id), eq(aiConversations.personId, personId));

/** Whether this person has this conversation. */
export function hasConversation(db: Db, id: string, personId: string): boolean {
  return db.select({ id: aiConversations.id }).from(aiConversations).where(own(id, personId)).get() !== undefined;
}

/**
 * Appends a question and its answer in one transaction, to the conversation `id` or, for `null`, to a new one.
 * Returns the conversation's id, or `null` when it or the person was removed while the answer was on its way.
 */
export function saveExchange(
  db: Db,
  exchange: ConversationScope & {
    id: string | null;
    personId: string;
    question: string;
    answer: string;
    toolCalls: ToolSummary[];
    hadProposals: boolean;
  },
): string | null {
  return db.transaction((tx) => {
    const time = now().toISOString();
    const about = { scope: exchange.scope, listingIdsJson: JSON.stringify(exchange.listingIds), updatedAt: time };
    let id = exchange.id;
    let position = 0;
    if (id === null) {
      if (!tx.select({ id: people.id }).from(people).where(eq(people.id, exchange.personId)).get()) return null;
      id = crypto.randomUUID();
      tx.insert(aiConversations)
        .values({ id, personId: exchange.personId, title: titleOf(exchange.question), createdAt: time, ...about })
        .run();
    } else {
      if (tx.update(aiConversations).set(about).where(own(id, exchange.personId)).run().changes === 0) return null;
      const last = tx.select({ position: max(aiMessages.position) }).from(aiMessages).where(eq(aiMessages.conversationId, id)).get();
      position = (last?.position ?? -1) + 1;
    }
    tx.insert(aiMessages)
      .values([
        { conversationId: id, position, role: "user", content: exchange.question, createdAt: time },
        {
          conversationId: id,
          position: position + 1,
          role: "assistant",
          content: exchange.answer,
          toolCallsJson: JSON.stringify(exchange.toolCalls),
          hadProposals: exchange.hadProposals,
          createdAt: time,
        },
      ])
      .run();
    return id;
  });
}

/** The rows as the routes answer them. A listing deleted since is left out. */
function present(db: Db, rows: (typeof aiConversations.$inferSelect)[]) {
  const idsOf = new Map(rows.map((row) => [row.id, JSON.parse(row.listingIdsJson) as string[]]));
  const ids = [...new Set([...idsOf.values()].flat())];
  const titles = new Map(
    ids.length
      ? db.select({ id: listings.id, title: listings.title }).from(listings).where(inArray(listings.id, ids)).all().map((row) => [row.id, row.title])
      : [],
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    scope: row.scope,
    listings: idsOf.get(row.id)!.flatMap((id) => (titles.has(id) ? [{ id, title: titles.get(id)! }] : [])),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

/** The person's conversations, newest change first. */
export function listConversations(db: Db, personId: string) {
  const rows = db
    .select()
    .from(aiConversations)
    .where(eq(aiConversations.personId, personId))
    .orderBy(desc(aiConversations.updatedAt), desc(aiConversations.createdAt))
    .limit(LIST_MAX)
    .all();
  return present(db, rows);
}

/** One conversation with its messages in order, or `null` when this person has no such one. */
export function readConversation(db: Db, id: string, personId: string) {
  const row = db.select().from(aiConversations).where(own(id, personId)).get();
  if (!row) return null;
  const messages = db
    .select()
    .from(aiMessages)
    .where(eq(aiMessages.conversationId, id))
    .orderBy(asc(aiMessages.position))
    .all()
    .map((message) => ({
      position: message.position,
      role: message.role,
      content: message.content,
      toolCalls: JSON.parse(message.toolCallsJson) as ToolSummary[],
      hadProposals: message.hadProposals,
      createdAt: message.createdAt,
    }));
  return { ...present(db, [row])[0]!, messages };
}

/** `false` when this person has no such conversation. */
export function deleteConversation(db: Db, id: string, personId: string): boolean {
  return db.transaction((tx) => {
    if (!tx.select({ id: aiConversations.id }).from(aiConversations).where(own(id, personId)).get()) return false;
    tx.delete(aiMessages).where(eq(aiMessages.conversationId, id)).run();
    tx.delete(aiConversations).where(eq(aiConversations.id, id)).run();
    return true;
  });
}

/** Call it in the transaction that removes the person. */
export function deleteConversationsOf(db: Pick<Db, "select" | "delete">, personId: string): void {
  const theirs = db.select({ id: aiConversations.id }).from(aiConversations).where(eq(aiConversations.personId, personId));
  db.delete(aiMessages).where(inArray(aiMessages.conversationId, theirs)).run();
  db.delete(aiConversations).where(eq(aiConversations.personId, personId)).run();
}
