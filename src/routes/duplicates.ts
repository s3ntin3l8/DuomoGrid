import type { FastifyInstance } from "fastify";
import { eq, or } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { sortedPair } from "../domain/duplicates.js";
import { duplicateDismissals, listings } from "../db/schema.js";

/** A person's answer to "is this the same home?". Both rows keep all their data; only the pointer changes. */
export async function duplicatesRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");

  const listingOf = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];

  app.put<{ Params: { id: string }; Body: { of?: unknown } | null }>("/listings/:id/duplicate", async (request, reply) => {
    const row = listingOf(request.params.id);
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    const of = request.body?.of;
    if (of === null) {
      app.db.update(listings).set({ duplicateOf: null }).where(eq(listings.id, row.id)).run();
      return { id: row.id, duplicateOf: null };
    }
    if (typeof of !== "string") return reply.code(400).send({ error: "`of` must be a listing id or null." });
    const target = listingOf(of);
    if (!target) return reply.code(404).send({ error: "The other listing was not found." });
    // No chains: a linked target stands for its main listing.
    const mainId = target.duplicateOf ?? target.id;
    if (mainId === row.id) return reply.code(400).send({ error: "A listing cannot be linked to itself." });
    if (target.offer !== row.offer) return reply.code(400).send({ error: "A purchase and a rental cannot be linked." });
    app.db
      .update(listings)
      .set({ duplicateOf: mainId })
      .where(or(eq(listings.id, row.id), eq(listings.duplicateOf, row.id)))
      .run();
    return { id: row.id, duplicateOf: mainId };
  });

  app.post<{ Params: { id: string }; Body: { other?: unknown } | null }>("/listings/:id/duplicate/dismiss", async (request, reply) => {
    const row = listingOf(request.params.id);
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    const other = request.body?.other;
    if (typeof other !== "string" || other === row.id) return reply.code(400).send({ error: "`other` must be another listing's id." });
    if (!listingOf(other)) return reply.code(404).send({ error: "The other listing was not found." });
    const [firstId, secondId] = sortedPair(row.id, other);
    app.db.insert(duplicateDismissals).values({ firstId, secondId }).onConflictDoNothing().run();
    return { dismissed: true };
  });
}
