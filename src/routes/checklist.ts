import type { FastifyInstance } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { checklistItem, isChecklistKey, readChecklistChange, type ChecklistRow } from "../domain/viewing-checklist.js";
import { checklistItems, listings } from "../db/schema.js";
import { readChecklist, writeChecklistBatch } from "../services/checklist-store.js";
import { now as today } from "../services/clock.js";

export async function checklistRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");

  const listingOf = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];

  const ownEntry = (listingId: string, itemId: string) =>
    app.db
      .select()
      .from(checklistItems)
      .where(and(eq(checklistItems.id, itemId), eq(checklistItems.listingId, listingId), isNull(checklistItems.key)))
      .all()[0] as ChecklistRow | undefined;

  app.get<{ Params: { id: string } }>("/listings/:id/checklist", async (request, reply) => {
    const row = listingOf(request.params.id);
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    return { items: readChecklist(app.db, row) };
  });

  // Several answers at once, all or nothing.
  app.patch<{ Params: { id: string } }>("/listings/:id/checklist", async (request, reply) => {
    const row = listingOf(request.params.id);
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    const written = writeChecklistBatch(app.db, row, request.body, true);
    if (!written.ok) return reply.code(400).send({ error: written.error });
    return { items: written.items, added: written.added };
  });

  app.put<{ Params: { id: string; key: string } }>("/listings/:id/checklist/:key", async (request, reply) => {
    const { id, key } = request.params;
    if (!listingOf(id)) return reply.code(404).send({ error: "Listing not found." });
    if (!isChecklistKey(key)) return reply.code(400).send({ error: "Unknown checklist key." });
    const parsed = readChecklistChange(request.body, false);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const updatedAt = today().toISOString();
    const stored = app.db
      .insert(checklistItems)
      .values({ id: crypto.randomUUID(), listingId: id, key, ...parsed.change, updatedAt })
      .onConflictDoUpdate({ target: [checklistItems.listingId, checklistItems.key], set: { ...parsed.change, updatedAt } })
      .returning()
      .get();
    return checklistItem(stored);
  });

  app.post<{ Params: { id: string } }>("/listings/:id/checklist", async (request, reply) => {
    const { id } = request.params;
    if (!listingOf(id)) return reply.code(404).send({ error: "Listing not found." });
    const parsed = readChecklistChange(request.body, true);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    if (parsed.change.text === undefined) return reply.code(400).send({ error: "text is required." });
    const stored = app.db
      .insert(checklistItems)
      .values({ id: crypto.randomUUID(), listingId: id, ...parsed.change, updatedAt: today().toISOString() })
      .returning()
      .get();
    return reply.code(201).send(checklistItem(stored));
  });

  app.patch<{ Params: { id: string; itemId: string } }>("/listings/:id/checklist/:itemId", async (request, reply) => {
    const current = ownEntry(request.params.id, request.params.itemId);
    if (!current) return reply.code(404).send({ error: "Entry not found." });
    const parsed = readChecklistChange(request.body, true);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const stored = app.db
      .update(checklistItems)
      .set({ ...parsed.change, updatedAt: today().toISOString() })
      .where(eq(checklistItems.id, current.id))
      .returning()
      .get();
    return checklistItem(stored);
  });

  app.delete<{ Params: { id: string; itemId: string } }>("/listings/:id/checklist/:itemId", async (request, reply) => {
    const current = ownEntry(request.params.id, request.params.itemId);
    if (!current) return reply.code(404).send({ error: "Entry not found." });
    app.db.delete(checklistItems).where(eq(checklistItems.id, current.id)).run();
    return { deleted: true };
  });
}
