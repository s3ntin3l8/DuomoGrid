import { and, asc, eq, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { installIngestGuard } from "../auth/guard.js";
import { currentPerson } from "../auth/person.js";
import type { getDb } from "../db/client.js";
import { comments, listings, reactions, settings } from "../db/schema.js";
import { now } from "../services/clock.js";

/** The longest comment, counted in characters rather than UTF-16 units. */
const BODY_MAX = 2000;

type ReactionValue = (typeof reactions.$inferSelect)["value"];
export type ReactionView = { personId: string; value: ReactionValue; updatedAt: string };
export type CommentView = { id: string; personId: string; body: string; createdAt: string; updatedAt: string };

/** Listing id to what the household said about it, and the revision that was read at. */
export type Opinions = { revision: number; reactions: Map<string, ReactionView[]>; comments: Map<string, CommentView[]> };

const REVISION_KEY = "opinionRevision";

/**
 * Raised by every write of a rating or a comment, so that a desk can order the lists, details and write answers it
 * holds. Whatever changes `reactions` or `comments` calls it, or a desk keeps what it had.
 */
export function bumpOpinionRevision(db: Pick<ReturnType<typeof getDb>, "insert">): number {
  const stored = db
    .insert(settings)
    .values({ key: REVISION_KEY, value: "1" })
    .onConflictDoUpdate({ target: settings.key, set: { value: sql`cast(${settings.value} as integer) + 1` } })
    .returning()
    .get();
  return Number(stored.value);
}

function byListing<T extends { listingId: string }>(rows: T[]): Map<string, Omit<T, "listingId">[]> {
  const map = new Map<string, Omit<T, "listingId">[]>();
  for (const { listingId, ...view } of rows) {
    const list = map.get(listingId) ?? [];
    list.push(view);
    map.set(listingId, list);
  }
  return map;
}

/** Every rating and comment, read once per response. Each listing's lists are oldest first. */
export function readOpinions(db: ReturnType<typeof getDb>): Opinions {
  return {
    revision: Number(db.select().from(settings).where(eq(settings.key, REVISION_KEY)).get()?.value ?? 0),
    reactions: byListing(db.select().from(reactions).orderBy(asc(reactions.updatedAt), sql`rowid`).all()),
    comments: byListing(db.select().from(comments).orderBy(asc(comments.createdAt), sql`rowid`).all()),
  };
}

function fieldOf(body: unknown, key: string): unknown {
  return body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;
}

function parseBody(body: unknown): { value: string } | { error: string } {
  const text = fieldOf(body, "body");
  const value = typeof text === "string" ? text.trim() : "";
  const length = [...value].length;
  if (length < 1 || length > BODY_MAX) return { error: `body: expected 1 to ${BODY_MAX} characters.` };
  return { value };
}

function isReactionValue(value: unknown): value is ReactionValue {
  return value === "like" || value === "unsure" || value === "no";
}

/** Ratings and comments. Every write belongs to the current person; no request names an author. */
export async function reactionsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");

  /** The author of a write to a stored listing, or `null` once the refusal has been sent. */
  function authorOf(request: FastifyRequest, reply: FastifyReply, listingId: string): string | null {
    const current = currentPerson(app, request);
    if (!current) {
      reply.code(400).send({ error: "Choose who is using this device first." });
      return null;
    }
    const listing = app.db.select({ id: listings.id }).from(listings).where(eq(listings.id, listingId)).get();
    if (!listing) {
      reply.code(404).send({ error: "Listing not found." });
      return null;
    }
    return current.person.id;
  }

  /** The comment, when it is on this listing and the current person wrote it; otherwise the refusal is sent. */
  function ownComment(request: FastifyRequest, reply: FastifyReply, listingId: string, commentId: string) {
    const personId = authorOf(request, reply, listingId);
    if (personId === null) return null;
    const comment = app.db
      .select()
      .from(comments)
      .where(and(eq(comments.id, commentId), eq(comments.listingId, listingId)))
      .get();
    if (!comment) {
      reply.code(404).send({ error: "Comment not found." });
      return null;
    }
    if (comment.personId !== personId) {
      reply.code(403).send({ error: "Only the author can change this comment." });
      return null;
    }
    return comment;
  }

  /** Sent with every write that changes it, as a desk without the thread cannot count for itself. */
  function commentCount(listingId: string): number {
    return app.db.select({ total: sql<number>`count(*)` }).from(comments).where(eq(comments.listingId, listingId)).get()!.total;
  }

  app.put<{ Params: { id: string } }>("/listings/:id/reaction", async (request, reply) => {
    const listingId = request.params.id;
    const personId = authorOf(request, reply, listingId);
    if (personId === null) return reply;
    const value = fieldOf(request.body, "value");
    if (value === null) {
      app.db.delete(reactions).where(and(eq(reactions.listingId, listingId), eq(reactions.personId, personId))).run();
      bumpOpinionRevision(app.db);
      app.notify.rated(listingId, personId, null);
      return { reaction: null };
    }
    if (!isReactionValue(value)) return reply.code(400).send({ error: "value: expected like, unsure, no or null." });
    const updatedAt = now().toISOString();
    const before = app.db
      .select({ value: reactions.value })
      .from(reactions)
      .where(and(eq(reactions.listingId, listingId), eq(reactions.personId, personId)))
      .get();
    app.db
      .insert(reactions)
      .values({ listingId, personId, value, updatedAt })
      .onConflictDoUpdate({ target: [reactions.listingId, reactions.personId], set: { value, updatedAt } })
      .run();
    bumpOpinionRevision(app.db);
    // The same rating again is no change, and leaves one still waiting alone.
    if (before?.value !== value) app.notify.rated(listingId, personId, value);
    return { reaction: { personId, value, updatedAt } };
  });

  app.post<{ Params: { id: string } }>("/listings/:id/comments", async (request, reply) => {
    const listingId = request.params.id;
    const personId = authorOf(request, reply, listingId);
    if (personId === null) return reply;
    const parsed = parseBody(request.body);
    if ("error" in parsed) return reply.code(400).send(parsed);
    const createdAt = now().toISOString();
    const comment: CommentView = { id: crypto.randomUUID(), personId, body: parsed.value, createdAt, updatedAt: createdAt };
    app.db.insert(comments).values({ ...comment, listingId }).run();
    const opinionRevision = bumpOpinionRevision(app.db);
    app.notify.commented(personId, listingId, comment.body);
    return reply.code(201).send({ ...comment, commentCount: commentCount(listingId), opinionRevision });
  });

  app.patch<{ Params: { id: string; commentId: string } }>("/listings/:id/comments/:commentId", async (request, reply) => {
    const current = ownComment(request, reply, request.params.id, request.params.commentId);
    if (!current) return reply;
    const parsed = parseBody(request.body);
    if ("error" in parsed) return reply.code(400).send(parsed);
    const { listingId: _listingId, ...view } = current;
    const changed: CommentView = { ...view, body: parsed.value, updatedAt: now().toISOString() };
    app.db.update(comments).set({ body: changed.body, updatedAt: changed.updatedAt }).where(eq(comments.id, current.id)).run();
    bumpOpinionRevision(app.db);
    return changed;
  });

  app.delete<{ Params: { id: string; commentId: string } }>("/listings/:id/comments/:commentId", async (request, reply) => {
    const current = ownComment(request, reply, request.params.id, request.params.commentId);
    if (!current) return reply;
    app.db.delete(comments).where(eq(comments.id, current.id)).run();
    const opinionRevision = bumpOpinionRevision(app.db);
    return { deleted: true, commentCount: commentCount(current.listingId), opinionRevision };
  });
}
