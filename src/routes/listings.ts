import type { FastifyInstance } from "fastify";
import { and, asc, eq, or } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { currentPerson } from "../auth/person.js";
import { isAiConfigured } from "../domain/ai.js";
import type { Bodenrichtwert } from "../domain/bodenrichtwert.js";
import { parseIdentity, parseIngest } from "../domain/ingest.js";
import { fetchBodenrichtwert, sameLandSource, type LandSource } from "../domain/land-services.js";
import { berlinDate } from "../domain/events.js";
import { exportCsv } from "../domain/export.js";
import { findExisting, mergeIngest, type BrwColumns } from "../domain/merge.js";
import { hasUnits } from "../domain/units.js";
import { attachments, checklistItems, comments, duplicateDismissals, listingEvents, financingOffers, listingImages, listings, observations, people, reactions, travelTimes } from "../db/schema.js";
import { now as today } from "../services/clock.js";
import { extractDescriptionWithLlm } from "../services/description-extraction.js";
import { createBroadbandLookup } from "../services/broadband.js";
import { createFloodLookup } from "../services/flood.js";
import { createHeritageLookup } from "../services/heritage.js";
import { applyListingPatch, checkListingPatch } from "../services/listing-patch.js";
import { createListingPresenter, extractionColumns, landSourceOf, loadCurrentAiSettings, type ListingRow } from "../services/listing-view.js";
import { createNearbyLookup } from "../services/nearby.js";
import { createTravelTimes } from "../services/travel-times.js";

function columnsFromHit(hit: Bodenrichtwert, brwSource: string): BrwColumns {
  if (hit.status === "published") {
    return { brwStatus: "published", brwZone: hit.zone, brwEurPerM2: hit.eurPerM2, brwStichtag: hit.stichtag, brwSource };
  }
  if (hit.status === "unpublished") {
    return { brwStatus: "unpublished", brwZone: hit.zone, brwEurPerM2: null, brwStichtag: hit.stichtag, brwSource };
  }
  return { brwStatus: "none", brwZone: null, brwEurPerM2: null, brwStichtag: null, brwSource };
}

/** The observation copy of a body keeps what priced the listing, not the long text. */
function withoutLongText(body: unknown): unknown {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body ?? {};
  const { description: _description, details: _details, images: _images, ...rest } = body as Record<string, unknown>;
  return rest;
}

export async function listingsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");
  const presenter = createListingPresenter(app.db, app.config);
  const { pricesSeen, prices, present, context } = presenter;

  const nearby = createNearbyLookup(app);
  const flood = createFloodLookup(app);
  const heritage = createHeritageLookup(app);
  const broadband = createBroadbandLookup(app);
  const travel = createTravelTimes(app);
  const lookupInflight = new Map<string, Promise<ListingRow>>();
  const lookupFailedUntil = new Map<string, number>();

  function landValueCached(row: ListingRow, source: LandSource) {
    if (!sameLandSource(row.brwSource, source)) return false;
    if (row.brwStatus === "none") return true;
    if (row.brwStatus === "unpublished" && row.brwZone) return true;
    return row.brwStatus === "published" && Boolean(row.brwZone) && row.brwEurPerM2 != null && row.brwEurPerM2 > 0;
  }

  async function ensureBodenrichtwert(row: ListingRow, retry = false): Promise<ListingRow> {
    if (row.latitude == null || row.longitude == null) return row;
    const source = landSourceOf(row, presenter.assumptions());
    if (!source || landValueCached(row, source)) return row;
    const key = `${row.id}:${row.latitude}:${row.longitude}:${source.key}`;
    if (retry) lookupFailedUntil.delete(key);
    const until = lookupFailedUntil.get(key);
    if (until != null && Date.now() < until) return row;
    const pending = lookupInflight.get(key);
    if (pending) return pending;
    const job = (async () => {
      try {
        const hit = await fetchBodenrichtwert(source.state, row.latitude as number, row.longitude as number);
        lookupFailedUntil.delete(key);
        app.db.update(listings).set(columnsFromHit(hit, source.key)).where(eq(listings.id, row.id)).run();
        return app.db.select().from(listings).where(eq(listings.id, row.id)).all()[0] ?? row;
      } catch {
        lookupFailedUntil.set(key, Date.now() + 30_000);
        return row;
      } finally {
        lookupInflight.delete(key);
      }
    })();
    lookupInflight.set(key, job);
    return job;
  }

  /** Every saved listing as the list response and the export show it. */
  function listRows() {
    const ctx = context();
    // Cached travel times only: the list never asks the service.
    const travelOf = travel.cached();
    return app.db
      .select()
      .from(listings)
      .all()
      .map((row) => ({
        ...present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions),
        travelTimes: travelOf(row),
      }));
  }

  app.get("/listings", async () => listRows());

  // A static path wins over `/listings/:id`, so `export` is never read as an id.
  app.get<{ Querystring: { format?: unknown } }>("/listings/export", async (request, reply) => {
    const { format } = request.query;
    if (format !== "csv" && format !== "json") return reply.code(400).send({ error: "format must be csv or json." });
    const exportedAt = today();
    const rows = listRows();
    reply.header("content-disposition", `attachment; filename="duomogrid-${berlinDate(exportedAt)}.${format}"`).header("cache-control", "no-store");
    if (format === "json") return { exportedAt: exportedAt.toISOString(), listings: rows };
    const household = app.db.select({ id: people.id, name: people.name }).from(people).orderBy(asc(people.createdAt), asc(people.name)).all();
    return reply.type("text/csv; charset=utf-8").send(exportCsv(rows, household));
  });

  app.get<{ Params: { id: string }; Querystring: { retry?: string } }>("/listings/:id", async (request, reply) => {
    const row = app.db.select().from(listings).where(eq(listings.id, request.params.id)).all()[0];
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    // `?retry=lookups` is the desk's Try again: a failed land value, place or travel-time lookup is started over at once.
    const retry = request.query.retry === "lookups";
    const stored = await ensureBodenrichtwert(row, retry);
    const ctx = context();
    const detail = present(stored, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions, true);
    return { ...detail, nearby: nearby.ensure(stored, retry), travelTimes: travel.ensure(stored, retry), flood: flood.ensure(stored, retry), heritage: heritage.ensure(stored, ctx.model, retry), broadband: broadband.ensure(stored, retry) };
  });

  app.patch<{
    Params: { id: string };
    Body: {
      notes?: unknown;
      status?: unknown;
      latitude?: unknown;
      longitude?: unknown;
      clearPoint?: unknown;
      livingAreaM2?: unknown;
      plotAreaM2?: unknown;
      rooms?: unknown;
      city?: unknown;
      district?: unknown;
      state?: unknown;
      propertyType?: unknown;
      yearBuilt?: unknown;
      energyClass?: unknown;
      priceEur?: unknown;
      offerEur?: unknown;
      offerMadeOn?: unknown;
      offerAnswer?: unknown;
      counterEur?: unknown;
      passReason?: unknown;
      agreedPriceEur?: unknown;
      agreedOn?: unknown;
      renovationEur?: unknown;
      heatingInCondoFee?: unknown;
      plannedLivingAreaM2?: unknown;
      valuation?: unknown;
      units?: unknown;
      offline?: unknown;
    };
  }>("/listings/:id", async (request, reply) => {
    const row = app.db.select().from(listings).where(eq(listings.id, request.params.id)).all()[0];
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    const checked = checkListingPatch(app.db, row, (request.body ?? {}) as Record<string, unknown>);
    if (!checked.ok) return reply.code(400).send({ error: checked.error });
    applyListingPatch(app.db, row, checked, { now: today().toISOString(), rawJson: JSON.stringify(withoutLongText(request.body)) });
    const stored = app.db.select().from(listings).where(eq(listings.id, row.id)).all()[0];
    const ctx = context();
    const detail = present(stored, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions, true);
    // A write never asks the service. With nothing cached for the point this is null and the desk reads the listing.
    const times = travel.cached()(stored);
    return { ...detail, nearby: nearby.view(stored), travelTimes: times.status === "pending" ? null : times, flood: flood.view(stored), heritage: heritage.view(stored, ctx.model), broadband: broadband.view(stored) };
  });

  // A gallery asks for every picture at once, which would use up the default limit.
  app.get<{ Params: { id: string; imageId: string } }>(
    "/listings/:id/images/:imageId",
    { config: { rateLimit: { max: 1000, timeWindow: "1 minute" } } },
    async (request, reply) => {
      // The path on disk comes from the row, never from the request.
      const image = app.db
        .select()
        .from(listingImages)
        .where(and(eq(listingImages.id, request.params.imageId), eq(listingImages.listingId, request.params.id)))
        .all()[0];
      const file = image ? await app.images.read(image.listingId, image.id) : null;
      if (!image || !file) return reply.code(404).send({ error: "Image not found." });
      return reply
        .header("x-content-type-options", "nosniff")
        .header("cache-control", "private, max-age=31536000, immutable")
        .type(image.mime)
        .send(file);
    },
  );

  app.delete<{ Params: { id: string } }>("/listings/:id", async (request, reply) => {
    const row = app.db.select().from(listings).where(eq(listings.id, request.params.id)).all()[0];
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    app.db.transaction((tx) => {
      // The others are listings of their own again.
      tx.update(listings).set({ duplicateOf: null }).where(eq(listings.duplicateOf, row.id)).run();
      tx.delete(duplicateDismissals).where(or(eq(duplicateDismissals.firstId, row.id), eq(duplicateDismissals.secondId, row.id))).run();
      tx.delete(reactions).where(eq(reactions.listingId, row.id)).run();
      tx.delete(comments).where(eq(comments.listingId, row.id)).run();
      tx.delete(travelTimes).where(eq(travelTimes.listingId, row.id)).run();
      tx.delete(attachments).where(eq(attachments.listingId, row.id)).run();
      tx.delete(checklistItems).where(eq(checklistItems.listingId, row.id)).run();
      tx.delete(financingOffers).where(eq(financingOffers.listingId, row.id)).run();
      tx.delete(listingEvents).where(eq(listingEvents.listingId, row.id)).run();
      tx.delete(listingImages).where(eq(listingImages.listingId, row.id)).run();
      tx.delete(observations).where(eq(observations.listingId, row.id)).run();
      tx.delete(listings).where(eq(listings.id, row.id)).run();
    });
    app.images.remove(row.id);
    app.attachments.removeListing(row.id);
    return { deleted: true };
  });

  // A client opened a saved link and the portal says the listing is gone. The server never asks the portal itself.
  app.post("/listings/offline", async (request, reply) => {
    const identity = parseIdentity(request.body);
    if (!identity) return reply.code(400).send({ error: "Send the externalId or the sourceUrl of the listing." });
    const row = findExisting(app.db.select().from(listings).all(), identity);
    // Only the first report dates it. An unknown listing is not stored.
    if (row && row.offlineSince == null) {
      app.db.update(listings).set({ offlineSince: today().toISOString() }).where(eq(listings.id, row.id)).run();
    }
    return reply.code(204).send();
  });

  app.post<{ Querystring: { updateOnly?: string } }>("/listings", async (request, reply) => {
    const parsed = parseIngest(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const updateOnly = request.query.updateOnly === "1" || request.query.updateOnly === "true";
    const listing = parsed.listing;
    const now = today().toISOString();
    const existing = findExisting(app.db.select().from(listings).all(), listing);
    const latestPrice = existing ? (prices().get(existing.id) ?? null) : null;
    const merged = mergeIngest(existing, listing, parsed.provided, {
      updateOnly,
      latestPrice,
      seenPrices: existing ? pricesSeen(existing.id) : 0,
      now,
      newId: crypto.randomUUID(),
    });
    if (merged.kind === "not-saved") return reply.code(204).send();
    if (merged.kind === "refused") return reply.code(422).send({ error: merged.error });
    const id = merged.id;
    const observation = merged.observation
      ? {
          listingId: id,
          seenAt: now,
          ...merged.observation,
          rawJson: JSON.stringify(withoutLongText(request.body)),
        }
      : null;
    if (merged.kind === "insert") {
      app.db.insert(listings).values(merged.row).run();
      if (observation) app.db.insert(observations).values(observation).run();
    } else if (merged.kind === "update") {
      if (updateOnly) {
        app.db.transaction((tx) => {
          tx.update(listings).set(merged.row).where(eq(listings.id, id)).run();
          if (observation) tx.insert(observations).values(observation).run();
        });
      } else {
        app.db.update(listings).set(merged.row).where(eq(listings.id, id)).run();
        if (observation) app.db.insert(observations).values(observation).run();
      }
    }
    // Who saved is told nothing. The extension and the apps usually send no person, so everybody hears it.
    const actorId = currentPerson(app, request)?.person.id ?? null;
    if (merged.kind === "insert") app.notify.listingSaved(actorId, merged.row.title);
    else if (existing && latestPrice != null && observation?.priceEur != null) {
      app.notify.priceDown(actorId, updateOnly ? existing.title : listing.title, latestPrice, observation.priceEur);
    }
    if (updateOnly) {
      const refreshed = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
      const fresh = context();
      reply.code(200);
      return { created: false, ...present(refreshed, fresh.priceMap, fresh.past, fresh.model, fresh.copies, fresh.events, fresh.attachments, fresh.financingOffers, fresh.places, fresh.opinions) };
    }
    // Only another non-empty list retires copies. A save without images, or with all of them refused, removes nothing.
    if (listing.images.length > 0) app.images.prune(id, listing.images.map((image) => image.url));
    const created = merged.kind === "insert";
    const stored = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
    const aiSettings = loadCurrentAiSettings(app.db, app.config, app.encryption);
    if (
      aiSettings.autoExtractOnSave &&
      isAiConfigured(aiSettings) &&
      stored.descriptionJson &&
      !stored.llmExtractionJson
    ) {
      const descSnapshot = stored.descriptionJson;
      void extractDescriptionWithLlm(
        aiSettings,
        listing.description,
        listing.details,
        descSnapshot,
        undefined,
        hasUnits(stored),
      )
        .then(({ units, ...extracted }) => {
          const current = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
          if (current && current.descriptionJson === descSnapshot) {
            app.db
              .update(listings)
              .set(extractionColumns(extracted, units, current))
              .where(eq(listings.id, id))
              .run();
          }
        })
        .catch((err: unknown) => {
          app.log.warn({ err, listingId: id }, "Auto-extraction with AI failed; keeping regex fallback");
        });
    }
    const ctx = context();
    reply.code(created ? 201 : 200);
    const response = { created, ...present(stored, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions) };
    // Not awaited: the save answers before any image is downloaded.
    app.images.sync(id);
    return response;
  });
}
