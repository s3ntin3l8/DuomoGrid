import { desc, eq } from "drizzle-orm";
import { normalizeAiSettings, type AiSettings } from "../domain/ai.js";
import { normalizeAssumptions } from "../domain/assumptions.js";
import { resolveState } from "../domain/reference.js";
import { analyze } from "../domain/analyze.js";
import { cohortRows, cohortSummary, purchaseOf, rentAgainstBuy, type CohortRow } from "../domain/compare.js";
import { maxOffer } from "../domain/max-offer.js";
import { duplicateCandidates } from "../domain/duplicates.js";
import {
  describeFindings,
  withTextFlags,
  mergeExtractedFacts,
  sanitizeExtractedFacts,
  type DescriptionFindings,
  type StoredLlmExtraction,
} from "../domain/describe.js";
import { parseCorrections } from "../domain/corrections.js";
import { priceHistoryOf } from "../domain/history.js";
import { nextEvent, withPortalDeadline, type ListingEvent } from "../domain/events.js";
import { offerView } from "../domain/offer.js";
import { buildProject } from "../domain/build-project.js";
import { extractedUnitsColumn, hasUnits, parseUnitList, unitRentSum, type Unit } from "../domain/units.js";
import { censusRentFor, loadCensusRents } from "./census-rent-file.js";
import { readRentIndexes } from "./rent-index-store.js";
import { localRentRange, rentIndexEstimate } from "../domain/valuation/rent-index.js";
import { valuationOf } from "../domain/valuation/index.js";
import { parseValuation } from "../domain/valuation/inputs.js";
import { now as today } from "./clock.js";
import { placeDistances, type Place } from "../domain/places.js";
import { readPlaces } from "./places-store.js";
import type { TravelTimesView } from "./travel-times.js";
import { precisionOf } from "../domain/merge.js";
import type { Bodenrichtwert } from "../domain/bodenrichtwert.js";
import { landSourceFor, sameLandSource, type LandSource } from "../domain/land-services.js";
import { DEFAULT_ASSUMPTIONS } from "../domain/types.js";
import type { Assumptions, DetailPair, ImageRef, ListingDescription, ListingInput, Offer, ParkingType, PropertyType, Source, StateId } from "../domain/types.js";
import type { getDb } from "../db/client.js";
import { duplicateDismissals, listingImages, listings, observations, settings } from "../db/schema.js";
import { descriptionDigest } from "./description-extraction.js";
import type { BroadbandView } from "./broadband.js";
import { floodFact, type FloodView } from "./flood.js";
import { heritageFact, type HeritageView } from "./heritage.js";
import type { NearbyView } from "./nearby.js";
import { districtSaleBandFor } from "./district-band-file.js";
import type { EncryptionService } from "./encryption.js";
import { readAttachments, type AttachmentView } from "../routes/attachments.js";
import { readEvents } from "./event-store.js";
import { readAllFinancingOffers, type FinancingOfferView } from "./financing-offer-store.js";
import { readOpinions, type Opinions } from "../routes/reactions.js";

/** A saved listing as the API and the tools show it, and the reads they share. */
export type ListingRow = typeof listings.$inferSelect;
type DbInstance = ReturnType<typeof getDb>;
/** Listing id to image URL to the id of its copy. */
type CopyMap = Map<string, Map<string, string>>;

function jsonOr<T>(text: string | null, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function asInput(row: ListingRow, priceEur: number | null): ListingInput {
  let features: string[] = [];
  try {
    const parsed = JSON.parse(row.featuresJson) as unknown;
    if (Array.isArray(parsed)) features = parsed.map((item) => String(item));
  } catch {
    features = [];
  }
  return {
    source: row.source as Source,
    sourceUrl: row.sourceUrl,
    externalId: row.externalId,
    title: row.title,
    offer: row.offer as Offer,
    priceEur,
    livingAreaM2: row.livingAreaM2,
    plotAreaM2: row.plotAreaM2,
    rooms: row.rooms,
    city: row.city,
    district: row.district,
    postalCode: row.postalCode,
    state: (row.state as ListingInput["state"]) ?? null,
    street: row.street,
    latitude: row.latitude,
    longitude: row.longitude,
    locationPrecision: precisionOf(row.locationPrecision),
    propertyType: row.propertyType as PropertyType,
    yearBuilt: row.yearBuilt,
    yearRefurbished: row.yearRefurbished,
    energyClass: row.energyClass,
    energyKwh: row.energyKwh,
    energyCert: (row.energyCert as ListingInput["energyCert"]) ?? null,
    heating: row.heating,
    condoFeeEur: row.condoFeeEur,
    coldRentEur: row.coldRentEur,
    warmRentEur: row.warmRentEur,
    depositEur: row.depositEur,
    rentContract: (row.rentContract as ListingInput["rentContract"]) ?? null,
    commissionPercent: row.commissionPercent,
    commissionText: row.commissionText,
    condition: row.condition,
    floor: row.floor,
    features,
    snippet: row.snippet,
    leasehold: row.leasehold,
    groundRentEur: row.groundRentEur,
    monument: row.monument,
    tenantOccupied: row.tenantOccupied,
    heatingSystem: row.heatingSystem,
    energySource: row.energySource,
    parkingSpaces: row.parkingSpaces,
    parkingType: (row.parkingType as ParkingType | null) ?? null,
    parkingPriceEur: row.parkingPriceEur,
    bathrooms: row.bathrooms,
    bedrooms: row.bedrooms,
    availableFrom: row.availableFrom,
    applicationDeadline: row.applicationDeadline,
    buildingObligation: row.buildingObligation,
    listedAt: row.listedAt,
    portalPreviousPriceEur: row.portalPreviousPriceEur,
    portalMarketEurPerM2: row.portalMarketEurPerM2,
    portalMarketLowEurPerM2: row.portalMarketLowEurPerM2,
    portalMarketHighEurPerM2: row.portalMarketHighEurPerM2,
    description: jsonOr<ListingDescription | null>(row.descriptionJson, null),
    details: jsonOr<DetailPair[]>(row.detailsJson, []),
    images: jsonOr<ImageRef[]>(row.imagesJson, []),
  };
}

export function toCohort(row: ListingRow, priceEur: number | null): CohortRow {
  return {
    offer: row.offer as Offer,
    city: row.city,
    propertyType: row.propertyType,
    livingAreaM2: row.livingAreaM2,
    priceEur,
    coldRentEur: row.coldRentEur,
    condoFeeEur: row.condoFeeEur,
  };
}

/** The service that would be asked about this listing now. `null` when its state has none. */
export function landSourceOf(row: ListingRow, model: Assumptions): LandSource | null {
  return landSourceFor(resolveState({ state: row.state as StateId | null, postalCode: row.postalCode }, model).id);
}

export function bodenrichtwertView(row: ListingRow, model: Assumptions) {
  if (row.latitude == null || row.longitude == null) return null;
  const source = landSourceOf(row, model);
  if (!source) return { status: "none" as const, zone: null, eurPerM2: null, stichtag: null };
  // An answer from another service (a corrected state, an older year) is not an answer for this listing.
  if (!sameLandSource(row.brwSource, source)) return { status: "unknown" as const, zone: null, eurPerM2: null, stichtag: null };
  if (row.brwStatus === "published" && row.brwZone && row.brwEurPerM2 != null && row.brwEurPerM2 > 0) {
    return { status: "published" as const, zone: row.brwZone, eurPerM2: row.brwEurPerM2, stichtag: row.brwStichtag };
  }
  if (row.brwStatus === "unpublished" && row.brwZone) {
    return { status: "unpublished" as const, zone: row.brwZone, eurPerM2: null, stichtag: row.brwStichtag };
  }
  if (row.brwStatus === "none") return { status: "none" as const, zone: null, eurPerM2: null, stichtag: null };
  return { status: "unknown" as const, zone: null, eurPerM2: null, stichtag: null };
}

export function asBodenrichtwert(view: ReturnType<typeof bodenrichtwertView>): Bodenrichtwert | null {
  if (!view || view.status === "unknown") return null;
  if (view.status === "none") return { status: "none" };
  if (view.status === "unpublished") return { status: "unpublished", zone: view.zone, stichtag: view.stichtag };
  return { status: "published", zone: view.zone, eurPerM2: view.eurPerM2, stichtag: view.stichtag };
}

/**
 * Findings depend only on the description text, which changes on a save and not on a read. Reading the list would
 * otherwise rescan every description on every load, so the result is kept per stored text.
 */
const findingsCache = new Map<string, DescriptionFindings>();
const FINDINGS_CACHE_MAX = 500;

export function findingsFor(
  stored: string | null,
  description: ListingDescription | null,
  llmStoredJson: string | null = null,
): DescriptionFindings {
  if (stored && llmStoredJson) {
    const digest = descriptionDigest(stored);
    const llmKey = `${digest}:${descriptionDigest(llmStoredJson)}`;
    const cachedLlm = findingsCache.get(llmKey);
    if (cachedLlm) return cachedLlm;
    try {
      const parsed = JSON.parse(llmStoredJson) as StoredLlmExtraction;
      if (parsed && parsed.descriptionHash === digest && Array.isArray(parsed.items)) {
        const llmFound: DescriptionFindings = {
          items: parsed.items,
          renovatedYear: parsed.renovatedYear ?? null,
          heatingReplacedYear: parsed.heatingReplacedYear ?? null,
          // An extraction cached before the text rule may hold `null` for a flag.
          extractedFacts: withTextFlags(sanitizeExtractedFacts(parsed.extractedFacts), describeFindings(description).extractedFacts),
          source: "llm",
          model: parsed.model ?? null,
        };
        if (findingsCache.size >= FINDINGS_CACHE_MAX) findingsCache.clear();
        findingsCache.set(llmKey, llmFound);
        return llmFound;
      }
    } catch {
      /* ignore invalid cached JSON and fall back to regex */
    }
  }
  if (!stored) return { ...describeFindings(description), source: "regex", model: null };
  const cached = findingsCache.get(stored);
  if (cached) return cached;
  const found: DescriptionFindings = { ...describeFindings(description), source: "regex", model: null };
  if (findingsCache.size >= FINDINGS_CACHE_MAX) findingsCache.clear();
  findingsCache.set(stored, found);
  return found;
}

/**
 * What an extraction writes. `current` must be read after the model answered: the user may have edited the units, or
 * made the listing something that has none, meanwhile.
 */
export function extractionColumns(
  extracted: StoredLlmExtraction,
  units: Unit[] | undefined,
  current: { offer: string; propertyType: string; unitsJson: string | null } | undefined,
) {
  const unitsJson = current && hasUnits(current) ? extractedUnitsColumn(current.unitsJson, units) : null;
  return { llmExtractionJson: JSON.stringify(extracted), ...(unitsJson != null ? { unitsJson } : {}) };
}

/** The env settings that turn a point lookup off. A switched-off lookup's cached answer raises no flag either. */
export type LookupSwitches = { FLOOD_LOOKUP?: string; HERITAGE_LOOKUP?: string };

export function createListingPresenter(db: DbInstance, switches: LookupSwitches) {
  function assumptions(): Assumptions {
    const row = db.select().from(settings).where(eq(settings.key, "assumptions")).all()[0];
    if (!row) return DEFAULT_ASSUMPTIONS;
    try {
      return normalizeAssumptions(JSON.parse(row.value));
    } catch {
      return DEFAULT_ASSUMPTIONS;
    }
  }

  /** How many prices this desk has seen. A row without a price is not one. */
  function pricesSeen(listingId: string): number {
    return db.select().from(observations).where(eq(observations.listingId, listingId)).all().filter((row) => row.priceEur != null).length;
  }

  function prices(): Map<string, number | null> {
    const map = new Map<string, number | null>();
    const rows = db.select().from(observations).orderBy(desc(observations.seenAt)).all();
    for (const row of rows) {
      if (!map.has(row.listingId)) map.set(row.listingId, row.priceEur);
    }
    return map;
  }

  /** Every observation of every listing, newest first. The list response caps what it sends; the history does not. */
  function history(): Map<string, { seenAt: string; priceEur: number | null }[]> {
    const map = new Map<string, { seenAt: string; priceEur: number | null }[]>();
    const rows = db.select().from(observations).orderBy(desc(observations.seenAt)).all();
    for (const row of rows) {
      const list = map.get(row.listingId) ?? [];
      list.push({ seenAt: row.seenAt, priceEur: row.priceEur });
      map.set(row.listingId, list);
    }
    return map;
  }

  /** Every image copy, read once per response. */
  function copies(): CopyMap {
    const map: CopyMap = new Map();
    for (const row of db.select().from(listingImages).all()) {
      const byUrl = map.get(row.listingId) ?? new Map<string, string>();
      byUrl.set(row.url, row.id);
      map.set(row.listingId, byUrl);
    }
    return map;
  }

  /** Every viewing and deadline, read once per response. Each listing's list is in order. */
  function events(): Map<string, ListingEvent[]> {
    const map = new Map<string, ListingEvent[]>();
    for (const event of readEvents(db)) {
      const list = map.get(event.listingId) ?? [];
      list.push(event);
      map.set(event.listingId, list);
    }
    return map;
  }

  /**
   * `full` adds the long description, the detail pairs and the findings read from the description.
   * The list leaves them out, but analysis sees the same input either way, so a score never depends on which route asked.
   * `"findings"` is `full` without the maximum offer and the valuation, for a caller that reads neither.
   */
  function present(
    row: ListingRow,
    priceMap: Map<string, number | null>,
    past: Map<string, { seenAt: string; priceEur: number | null }[]>,
    model: Assumptions,
    copied: CopyMap,
    dated: Map<string, ListingEvent[]>,
    filed: Map<string, AttachmentView[]>,
    offered: Map<string, FinancingOfferView[]>,
    places: Place[],
    voiced: Opinions,
    full: boolean | "findings" = false,
  ) {
    const priceEur = priceMap.get(row.id) ?? null;
    const input = asInput(row, priceEur);
    const rawFindings = findingsFor(row.descriptionJson, input.description, row.llmExtractionJson);
    // Facts read from the text only fill a gap. A stored value from the portal or PATCH always wins.
    const { analysed, filledFields } = mergeExtractedFacts(input, rawFindings);
    // With every unit vacant or rented, their sum is the rent. The stored figure is left as it is.
    const units = hasUnits(row) ? parseUnitList(row.unitsJson).units : null;
    const unitRent = units ? unitRentSum(units) : null;
    if (unitRent != null) analysed.coldRentEur = unitRent;
    const findings: DescriptionFindings = {
      ...rawFindings,
      filledFields,
    };
    const bandQuery = {
      offer: row.offer,
      propertyType: row.propertyType,
      city: row.city,
      district: row.district,
      state: row.state,
    };
    const owner = parseValuation(row.valuationJson);
    // Shown and used by the comparison value: the band for this kind of house or size of building.
    const districtSaleBand = districtSaleBandFor({ ...bandQuery, houseKind: owner.kind, homes: owner.homes });
    const allObservations = past.get(row.id) ?? [];
    const priceHistory = priceHistoryOf({
      observations: allObservations,
      portalPreviousPriceEur: row.portalPreviousPriceEur,
      listedAt: row.listedAt,
      createdAt: row.createdAt,
      now: today(),
    });
    const bodenrichtwert = bodenrichtwertView(row, model);
    const landSource = bodenrichtwert ? landSourceOf(row, model) : null;
    const market = {
      worksEur: row.renovationEur,
      heatingInCondoFee: row.heatingInCondoFee,
      coldRentFromUnits: unitRent != null,
      bodenrichtwert: asBodenrichtwert(bodenrichtwert),
      // Flags and score keep the band chosen without the owner's inputs: they must not move them.
      districtSaleBand: districtSaleBandFor(bandQuery),
      findings: findings.items,
      heatingReplacedYear: findings.heatingReplacedYear,
      energySourceFromDescription: filledFields.includes("energySource"),
      leaseholdFromDescription: filledFields.includes("leasehold"),
      history: priceHistory,
      flood: floodFact(row, switches.FLOOD_LOOKUP),
      heritage: heritageFact(row, model, switches.HERITAGE_LOOKUP),
      nowYear: today().getFullYear(),
      now: today().toISOString(),
    };
    const analysis = analyze(analysed, model, market);
    const copyPath = (url: string | undefined) => {
      const imageId = url == null ? undefined : copied.get(row.id)?.get(url);
      return imageId ? `/listings/${row.id}/images/${imageId}` : null;
    };
    // The portal's deadline is computed from the column, so a re-save moves it. `eventCount` counts the household's own.
    const agenda = withPortalDeadline(dated.get(row.id) ?? [], row);
    const coverUrl = input.images.find((image) => image.kind === "photo")?.url;
    const saved = db.select().from(listings).all();
    const everyone = cohortRows(
      row,
      saved.map((item) => ({ id: item.id, duplicateOf: item.duplicateOf, ...toCohort(item, priceMap.get(item.id) ?? null) })),
    );
    const subject = toCohort(row, priceEur);
    const point = row.latitude != null && row.longitude != null ? { latitude: row.latitude, longitude: row.longitude } : null;
    // For the value estimate of a purchase and the comparative rent of a rental. Only detail responses call it.
    const rentIndexOf = () =>
      rentIndexEstimate({
        indexes: readRentIndexes(db),
        place: analysed,
        home: analysed,
        choice: owner.rentIndex,
        point,
        censusTable: point ? loadCensusRents() : null,
        now: today(),
      });
    return {
      id: row.id,
      status: row.status,
      notes: row.notes,
      offer: offerView(row),
      passReason: row.passReason,
      agreedPriceEur: row.agreedPriceEur,
      agreedOn: row.agreedOn,
      offlineSince: row.offlineSince,
      renovationEur: row.renovationEur,
      heatingInCondoFee: row.heatingInCondoFee,
      plannedLivingAreaM2: row.plannedLivingAreaM2,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      listing: full
        ? { ...input, images: input.images.map((image) => ({ ...image, copyPath: copyPath(image.url) })) }
        : { ...input, description: null, details: [], images: [] },
      // The list shows a thumbnail, so the first photo travels with every row. The rest stays on the detail route.
      coverUrl: coverUrl ?? null,
      coverCopyPath: copyPath(coverUrl),
      // The remove dialog names these, also when only the list's row is there.
      photoCount: input.images.filter((image) => image.kind === "photo").length,
      floorPlanCount: input.images.filter((image) => image.kind === "floorplan").length,
      descriptionFindings: full ? findings : null,
      // Both null on the list, in ingest responses and for anything but a multi-family house for sale.
      units: full ? units : null,
      coldRentSource: full && units ? (unitRent != null ? ("units" as const) : ("listing" as const)) : null,
      // The facts the user corrected, with what the portal last stated. Null on the list and in ingest responses.
      corrections: full ? parseCorrections(row.correctionsJson) : null,
      events: full ? agenda : null,
      nextEvent: nextEvent(agenda, today()),
      eventCount: dated.get(row.id)?.length ?? 0,
      attachments: full ? (filed.get(row.id) ?? []) : null,
      attachmentCount: filed.get(row.id)?.length ?? 0,
      // The banks' offers. Shown only: no figure here reads them.
      financingOffers: full ? (offered.get(row.id) ?? []) : null,
      financingOfferCount: offered.get(row.id)?.length ?? 0,
      reactions: voiced.reactions.get(row.id) ?? [],
      comments: full ? (voiced.comments.get(row.id) ?? []) : null,
      commentCount: voiced.comments.get(row.id)?.length ?? 0,
      // The household's revision these four were read at.
      opinionRevision: voiced.revision,
      analysis,
      // What `analyze()` was given here, so the desk's calculator can run it again with other figures and cannot drift.
      // The listing carries the facts read from the description, which `listing` above does not.
      analysisInputs: full ? { listing: { ...analysed, description: null, details: [], images: [] }, market } : null,
      // Dozens of analyses per listing, so only the detail responses pay for it (GET and PATCH of one listing). The list and the ingest responses send null.
      maxOffer: full === true ? maxOffer(analysed, model, market) : null,
      // Plot plus house, beside the analysis of the plot above and never part of it.
      buildProject: full === true ? buildProject(analysed, row.plannedLivingAreaM2, model, market) : null,
      // An estimate for display only, and only for one listing at a time.
      valuation: full === true
        ? valuationOf(
            { ...analysed, id: row.id, approximate: precisionOf(row.locationPrecision) === "approximate" },
            {
              owner,
              published:
                bodenrichtwert?.status === "published" ? { eurPerM2: bodenrichtwert.eurPerM2 } : null,
              constructionCostIndex: model.constructionCostIndex,
              censusRent: point ? censusRentFor({ ...analysed, ...point }) : null,
              // A rental has no value estimate, and reads the index once, for the range below.
              rentIndex: row.offer === "rent" ? null : rentIndexOf(),
              saleBand: districtSaleBand,
              rows: everyone,
              parkingEur: analysis.parkingEur,
              now: today(),
            },
          )
        : null,
      // A rented plot is no home, so the index has nothing to say about it.
      localRentRange: full === true && row.offer === "rent" && row.propertyType !== "land" ? localRentRange(rentIndexOf()) : null,
      duplicateOf: row.duplicateOf,
      duplicates: saved.filter((item) => item.duplicateOf === row.id).map((item) => item.id),
      duplicateCandidates:
        full === true
          ? duplicateCandidates(
              row.id,
              saved.map((item) => ({ ...item, priceEur: priceMap.get(item.id) ?? null })),
              db.select().from(duplicateDismissals).all(),
            )
          : null,
      observations: full ? allObservations : allObservations.slice(0, 12),
      priceHistory,
      cohort: cohortSummary(subject, everyone),
      rentComparison: rentAgainstBuy({ ...subject, purchase: purchaseOf(analysis, model.interestPercent), home: { listing: analysed, nowYear: market.nowYear } }, everyone, model),
      bodenrichtwert,
      bodenrichtwertService: landSource ? { name: landSource.name, attribution: landSource.attribution } : null,
      districtSaleBand,
      // Straight lines to the household's places. Shown only; no score reads them.
      placeDistances: placeDistances(point, places),
      // Filled by the detail and PATCH routes, which own the lookup.
      nearby: null as NearbyView | null,
      // Filled by the list, detail and PATCH routes, which own the cache.
      travelTimes: null as TravelTimesView | null,
      // Filled by the detail and PATCH routes, which own the lookup.
      flood: null as FloodView | null,
      // And the heritage map.
      heritage: null as HeritageView | null,
      // And the Breitbandatlas.
      broadband: null as BroadbandView | null,
    };
  }

  function context() {
    return { priceMap: prices(), past: history(), model: assumptions(), copies: copies(), events: events(), attachments: readAttachments(db), financingOffers: readAllFinancingOffers(db), places: readPlaces(db), opinions: readOpinions(db) };
  }

  return {
    assumptions,
    pricesSeen,
    prices,
    history,
    present,
    context,
  };
}

export function loadCurrentAiSettings(
  db: DbInstance,
  envConfig?: {
    AI_PROVIDER?: string;
    AI_BASE_URL?: string;
    AI_API_KEY?: string;
    AI_MODEL?: string;
  },
  encryption?: EncryptionService,
): AiSettings {
  const row = db.select().from(settings).where(eq(settings.key, "ai")).all()[0];
  let parsed: unknown = null;
  if (row) {
    try {
      parsed = JSON.parse(row.value);
    } catch {
      parsed = null;
    }
  }
  return normalizeAiSettings(parsed, envConfig, encryption);
}
