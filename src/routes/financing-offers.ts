import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { financingOffers, listings } from "../db/schema.js";
import { readFinancingOffer } from "../domain/financing-offer.js";
import { now as today } from "../services/clock.js";
import { financingOfferView, readFinancingOffers } from "../services/financing-offer-store.js";

export async function financingOffersRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");

  const listingOf = (id: string) => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];

  const offerOf = (listingId: string, offerId: string) =>
    app.db
      .select()
      .from(financingOffers)
      .where(and(eq(financingOffers.id, offerId), eq(financingOffers.listingId, listingId)))
      .all()[0];

  app.get<{ Params: { id: string } }>("/listings/:id/financing-offers", async (request, reply) => {
    if (!listingOf(request.params.id)) return reply.code(404).send({ error: "Listing not found." });
    return { offers: readFinancingOffers(app.db, request.params.id) };
  });

  app.post<{ Params: { id: string } }>("/listings/:id/financing-offers", async (request, reply) => {
    const listing = listingOf(request.params.id);
    if (!listing) return reply.code(404).send({ error: "Listing not found." });
    if (listing.offer === "rent") return reply.code(400).send({ error: "A rental has no financing offers." });
    const parsed = readFinancingOffer(request.body, false);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const stored = app.db
      .insert(financingOffers)
      .values({ id: crypto.randomUUID(), listingId: listing.id, ...parsed.offer, createdAt: today().toISOString() })
      .returning()
      .get();
    return reply.code(201).send(financingOfferView(stored));
  });

  app.patch<{ Params: { id: string; offerId: string } }>("/listings/:id/financing-offers/:offerId", async (request, reply) => {
    const current = offerOf(request.params.id, request.params.offerId);
    if (!current) return reply.code(404).send({ error: "Offer not found." });
    const parsed = readFinancingOffer(request.body, true);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    // Nothing to change is not an empty update, which SQLite refuses.
    if (Object.keys(parsed.offer).length === 0) return financingOfferView(current);
    const stored = app.db.update(financingOffers).set(parsed.offer).where(eq(financingOffers.id, current.id)).returning().get();
    return financingOfferView(stored);
  });

  app.delete<{ Params: { id: string; offerId: string } }>("/listings/:id/financing-offers/:offerId", async (request, reply) => {
    const current = offerOf(request.params.id, request.params.offerId);
    if (!current) return reply.code(404).send({ error: "Offer not found." });
    app.db.delete(financingOffers).where(eq(financingOffers.id, current.id)).run();
    return { deleted: true };
  });
}
