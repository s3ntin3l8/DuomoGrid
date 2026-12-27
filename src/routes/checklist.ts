import type { FastifyInstance } from "fastify";
import { and, eq, isNull, sql } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import type { analyze } from "../domain/analyze.js";
import { buildDueDiligenceInquiry } from "../domain/inquiry.js";
import type { ListingInput } from "../domain/types.js";
import {
  checklistItem,
  checklistQuestions,
  isChecklistKey,
  mergeChecklist,
  readChecklistChange,
  type ChecklistRow,
} from "../domain/viewing-checklist.js";
import { checklistItems, listings } from "../db/schema.js";
import { now as today } from "../services/clock.js";
import { createListingPresenter } from "../services/listing-view.js";

export async function checklistRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");
  const presenter = createListingPresenter(app.db);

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
    const ctx = presenter.context();
    const presented = presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions, "findings");
    const listing = presented.listing as ListingInput;
    // The same items the agent's inquiry is drafted from.
    const inquiry = buildDueDiligenceInquiry({
      listing,
      analysis: presented.analysis as ReturnType<typeof analyze>,
      findings: presented.descriptionFindings,
    });
    const rows = app.db
      .select()
      .from(checklistItems)
      .where(eq(checklistItems.listingId, row.id))
      .orderBy(sql`rowid`)
      .all();
    const asked = checklistQuestions(listing, inquiry.checklist.map((item) => item.key));
    return { items: mergeChecklist(asked, rows) };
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
