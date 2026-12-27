import type { FastifyInstance } from "fastify";
import { and, desc, eq, or } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { currentPerson } from "../auth/person.js";
import {
  isAiConfigured,
  normalizeAiSettings,
  type AiSettings,
} from "../domain/ai.js";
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
import { priceHistoryOf } from "../domain/history.js";
import { nextEvent, withPortalDeadline, type ListingEvent } from "../domain/events.js";
import { offerView, readOffer } from "../domain/offer.js";
import { buildProject, readPlannedArea } from "../domain/build-project.js";
import { extractedUnitsColumn, hasUnits, parseUnitList, readUnitsPatch, unitRentSum, type Unit } from "../domain/units.js";
import { readRenovation } from "../domain/renovation.js";
import { censusRentFor, loadCensusRents } from "../services/census-rent-file.js";
import { checkRentChoicePatch, readRentIndexes } from "../services/rent-index-store.js";
import { localRentRange, rentIndexEstimate } from "../domain/valuation/rent-index.js";
import { valuationOf } from "../domain/valuation/index.js";
import { parseValuation, readValuationPatch } from "../domain/valuation/inputs.js";
import { now as today } from "../services/clock.js";
import { placeDistances, type Place } from "../domain/places.js";
import { readPlaces } from "../services/places-store.js";
import { createTravelTimes, type TravelTimesView } from "../services/travel-times.js";
import { exactPoint, parseIdentity, parseIngest } from "../domain/ingest.js";
import {
  clearedBrw,
  clearedFlood,
  clearedHeritage,
  findExisting,
  keptBrw,
  mergeIngest,
  precisionOf,
  samePoint,
  type BrwColumns,
} from "../domain/merge.js";
import type { Bodenrichtwert } from "../domain/bodenrichtwert.js";
import { fetchBodenrichtwert, landSourceFor, sameLandSource, type LandSource } from "../domain/land-services.js";
import { DEFAULT_ASSUMPTIONS, STATES } from "../domain/types.js";
import type { Assumptions, DetailPair, ImageRef, ListingDescription, ListingInput, Offer, ParkingType, PropertyType, Source, StateId } from "../domain/types.js";
import type { getDb } from "../db/client.js";
import { attachments, checklistItems, comments, duplicateDismissals, listingEvents, listingImages, listings, observations, reactions, settings, travelTimes } from "../db/schema.js";
import { descriptionDigest, extractDescriptionWithLlm } from "../services/description-extraction.js";
import { createFloodLookup, type FloodView } from "../services/flood.js";
import { createHeritageLookup, type HeritageView } from "../services/heritage.js";
import { createNearbyLookup, type NearbyView } from "../services/nearby.js";
import { districtSaleBandFor } from "../services/district-band-file.js";
import type { EncryptionService } from "../services/encryption.js";
import { readAttachments, type AttachmentView } from "./attachments.js";
import { readEvents } from "./events.js";
import { readOpinions, type Opinions } from "./reactions.js";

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

function columnsFromHit(hit: Bodenrichtwert, brwSource: string): BrwColumns {
  if (hit.status === "published") {
    return { brwStatus: "published", brwZone: hit.zone, brwEurPerM2: hit.eurPerM2, brwStichtag: hit.stichtag, brwSource };
  }
  if (hit.status === "unpublished") {
    return { brwStatus: "unpublished", brwZone: hit.zone, brwEurPerM2: null, brwStichtag: hit.stichtag, brwSource };
  }
  return { brwStatus: "none", brwZone: null, brwEurPerM2: null, brwStichtag: null, brwSource };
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

const PROPERTY_TYPES = new Set(["apartment", "house", "land", "multi", "other"]);
const ENERGY_CLASSES = new Set(["A+", "A", "B", "C", "D", "E", "F", "G", "H"]);

export type FactPatch = {
  livingAreaM2?: number | null;
  plotAreaM2?: number | null;
  rooms?: number | null;
  city?: string;
  district?: string | null;
  state?: ListingInput["state"];
  propertyType?: PropertyType;
  yearBuilt?: number | null;
  energyClass?: string | null;
  priceEur?: number | null;
};

function owns(body: object, key: string) {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function optionalPositive(value: unknown, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return { ok: true, value };
  return { ok: false, error: `${label} must be a positive number, or empty.` };
}

export function readFacts(body: Record<string, unknown>): { ok: true; facts: FactPatch } | { ok: false; error: string } {
  const facts: FactPatch = {};
  if (owns(body, "livingAreaM2")) {
    const parsed = optionalPositive(body.livingAreaM2, "Living area");
    if (!parsed.ok) return parsed;
    facts.livingAreaM2 = parsed.value;
  }
  if (owns(body, "plotAreaM2")) {
    const parsed = optionalPositive(body.plotAreaM2, "Plot area");
    if (!parsed.ok) return parsed;
    facts.plotAreaM2 = parsed.value;
  }
  if (owns(body, "rooms")) {
    const parsed = optionalPositive(body.rooms, "Rooms");
    if (!parsed.ok) return parsed;
    facts.rooms = parsed.value;
  }
  if (owns(body, "priceEur")) {
    const parsed = optionalPositive(body.priceEur, "Price");
    if (!parsed.ok) return parsed;
    facts.priceEur = parsed.value;
  }
  if (owns(body, "city")) {
    const value = body.city;
    if (value === null || value === "") facts.city = "";
    else if (typeof value !== "string") return { ok: false, error: "City must be text." };
    else facts.city = value.trim().slice(0, 120);
  }
  if (owns(body, "district")) {
    const value = body.district;
    if (value === null || value === "") facts.district = null;
    else if (typeof value !== "string") return { ok: false, error: "District must be text." };
    else {
      const trimmed = value.trim().slice(0, 120);
      facts.district = trimmed.length > 0 ? trimmed : null;
    }
  }
  if (owns(body, "state")) {
    const value = body.state;
    if (value === null || value === "") facts.state = null;
    else if (typeof value === "string" && STATES.some((item) => item.id === value)) facts.state = value as ListingInput["state"];
    else return { ok: false, error: "Unknown state." };
  }
  if (owns(body, "propertyType")) {
    const value = body.propertyType;
    if (typeof value === "string" && PROPERTY_TYPES.has(value)) facts.propertyType = value as PropertyType;
    else return { ok: false, error: "Unknown property type." };
  }
  if (owns(body, "yearBuilt")) {
    const value = body.yearBuilt;
    if (value === null || value === "") facts.yearBuilt = null;
    else if (typeof value === "number" && Number.isInteger(value) && value >= 1600 && value <= 2100) facts.yearBuilt = value;
    else return { ok: false, error: "Year built must be an integer from 1600 to 2100, or empty." };
  }
  if (owns(body, "energyClass")) {
    const value = body.energyClass;
    if (value === null || value === "") facts.energyClass = null;
    else if (typeof value === "string" && ENERGY_CLASSES.has(value)) facts.energyClass = value;
    else return { ok: false, error: "Energy class must be A+ to H, or empty." };
  }
  return { ok: true, facts };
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

/** The observation copy of a body keeps what priced the listing, not the long text. */
function withoutLongText(body: unknown): unknown {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body ?? {};
  const { description: _description, details: _details, images: _images, ...rest } = body as Record<string, unknown>;
  return rest;
}

/** What an extraction writes. `storedUnits` must be read after the model answered: the user may have edited meanwhile. */
export function extractionColumns(extracted: StoredLlmExtraction, units: Unit[] | undefined, storedUnits: string | null) {
  const unitsJson = extractedUnitsColumn(storedUnits, units);
  return { llmExtractionJson: JSON.stringify(extracted), ...(unitsJson != null ? { unitsJson } : {}) };
}

export function createListingPresenter(db: DbInstance) {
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
      coldRentFromUnits: unitRent != null,
      bodenrichtwert: asBodenrichtwert(bodenrichtwert),
      // Flags and score keep the band chosen without the owner's inputs: they must not move them.
      districtSaleBand: districtSaleBandFor(bandQuery),
      findings: findings.items,
      heatingReplacedYear: findings.heatingReplacedYear,
      energySourceFromDescription: filledFields.includes("energySource"),
      leaseholdFromDescription: filledFields.includes("leasehold"),
      history: priceHistory,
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
      offlineSince: row.offlineSince,
      renovationEur: row.renovationEur,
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
      events: full ? agenda : null,
      nextEvent: nextEvent(agenda, today()),
      eventCount: dated.get(row.id)?.length ?? 0,
      attachments: full ? (filed.get(row.id) ?? []) : null,
      attachmentCount: filed.get(row.id)?.length ?? 0,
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
      rentComparison: rentAgainstBuy({ ...subject, purchase: purchaseOf(analysis), home: { listing: analysed, nowYear: market.nowYear } }, everyone, model),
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
    };
  }

  function context() {
    return { priceMap: prices(), past: history(), model: assumptions(), copies: copies(), events: events(), attachments: readAttachments(db), places: readPlaces(db), opinions: readOpinions(db) };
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

export async function listingsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/listings");
  const presenter = createListingPresenter(app.db);
  const { pricesSeen, prices, present, context } = presenter;

  const nearby = createNearbyLookup(app);
  const flood = createFloodLookup(app);
  const heritage = createHeritageLookup(app);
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

  app.get("/listings", async () => {
    const ctx = context();
    // Cached travel times only: the list never asks the service.
    const travelOf = travel.cached();
    return app.db
      .select()
      .from(listings)
      .all()
      .map((row) => ({
        ...present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions),
        travelTimes: travelOf(row),
      }));
  });

  app.get<{ Params: { id: string }; Querystring: { retry?: string } }>("/listings/:id", async (request, reply) => {
    const row = app.db.select().from(listings).where(eq(listings.id, request.params.id)).all()[0];
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    // `?retry=lookups` is the desk's Try again: a failed land value, place or travel-time lookup is started over at once.
    const retry = request.query.retry === "lookups";
    const stored = await ensureBodenrichtwert(row, retry);
    const ctx = context();
    const detail = present(stored, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions, true);
    return { ...detail, nearby: nearby.ensure(stored, retry), travelTimes: travel.ensure(stored, retry), flood: flood.ensure(stored, retry), heritage: heritage.ensure(stored, ctx.model, retry) };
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
      renovationEur?: unknown;
      plannedLivingAreaM2?: unknown;
      valuation?: unknown;
      units?: unknown;
      offline?: unknown;
    };
  }>("/listings/:id", async (request, reply) => {
    const row = app.db.select().from(listings).where(eq(listings.id, request.params.id)).all()[0];
    if (!row) return reply.code(404).send({ error: "Listing not found." });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const parsed = readFacts(body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const facts = parsed.facts;
    const offered = readOffer(body, row);
    if (!offered.ok) return reply.code(400).send({ error: offered.error });
    const budgeted = readRenovation(body, row);
    if (!budgeted.ok) return reply.code(400).send({ error: budgeted.error });
    // A type corrected in the same request counts.
    const planned = readPlannedArea(body, { propertyType: facts.propertyType ?? row.propertyType });
    if (!planned.ok) return reply.code(400).send({ error: planned.error });
    const united = readUnitsPatch(body, { ...row, propertyType: facts.propertyType ?? row.propertyType });
    if (!united.ok) return reply.code(400).send({ error: united.error });
    const valued = readValuationPatch(body, row);
    if (!valued.ok) return reply.code(400).send({ error: valued.error });
    const badChoice = checkRentChoicePatch(app.db, body, { ...row, ...facts });
    if (badChoice) return reply.code(400).send({ error: badChoice });
    if (owns(body, "offline") && typeof body.offline !== "boolean") {
      return reply.code(400).send({ error: "offline must be true or false." });
    }
    const notes = typeof body.notes === "string" ? body.notes.slice(0, 4000) : row.notes;
    const nextStatus =
      typeof body.status === "string" && ["open", "visit", "offer", "pass"].includes(body.status) ? body.status : row.status;
    const wantsClear = body.clearPoint === true;
    const wantsMove = owns(body, "latitude") || owns(body, "longitude");
    if (wantsClear && wantsMove) return reply.code(400).send({ error: "Send a point or clearPoint, not both." });
    let latitude = row.latitude;
    let longitude = row.longitude;
    let locationPrecision: "exact" | "approximate" | null = precisionOf(row.locationPrecision);
    if (wantsClear) {
      latitude = null;
      longitude = null;
      locationPrecision = null;
    } else if (wantsMove) {
      const placed = exactPoint(body.latitude, body.longitude);
      if (!placed) return reply.code(400).send({ error: "A point needs both coordinates in range." });
      // Sending the stored numbers back does not make an approximate point exact.
      if (!samePoint(row.latitude, row.longitude, placed.latitude, placed.longitude)) locationPrecision = "exact";
      latitude = placed.latitude;
      longitude = placed.longitude;
    }
    const pointMoved = !samePoint(row.latitude, row.longitude, latitude, longitude);
    const brw = pointMoved ? clearedBrw() : keptBrw(row);
    const now = today().toISOString();
    const priceTouched = facts.priceEur !== undefined;
    const nextPrice = facts.priceEur ?? null;
    const previousPrice = priceTouched ? (prices().get(row.id) ?? null) : null;
    const priceChanged = priceTouched && previousPrice !== nextPrice;
    // Setting it again keeps the first date.
    const offlineSince = body.offline === true ? (row.offlineSince ?? now) : body.offline === false ? null : row.offlineSince;
    const next = {
      notes,
      status: nextStatus,
      offlineSince,
      ...offered.changes,
      ...budgeted.changes,
      ...planned.changes,
      ...valued.changes,
      ...united.changes,
      latitude,
      longitude,
      locationPrecision,
      ...brw,
      ...(pointMoved ? { ...clearedFlood(), ...clearedHeritage() } : {}),
      livingAreaM2: facts.livingAreaM2 !== undefined ? facts.livingAreaM2 : row.livingAreaM2,
      plotAreaM2: facts.plotAreaM2 !== undefined ? facts.plotAreaM2 : row.plotAreaM2,
      rooms: facts.rooms !== undefined ? facts.rooms : row.rooms,
      city: facts.city !== undefined ? facts.city : row.city,
      district: facts.district !== undefined ? facts.district : row.district,
      state: facts.state !== undefined ? facts.state : row.state,
      propertyType: facts.propertyType ?? row.propertyType,
      yearBuilt: facts.yearBuilt !== undefined ? facts.yearBuilt : row.yearBuilt,
      energyClass: facts.energyClass !== undefined ? facts.energyClass : row.energyClass,
      coldRentEur: priceChanged && row.offer === "rent" ? nextPrice : row.coldRentEur,
      updatedAt: now,
    };
    app.db.transaction((tx) => {
      tx.update(listings).set(next).where(eq(listings.id, row.id)).run();
      if (!priceChanged) return;
      tx.insert(observations).values({
        listingId: row.id,
        seenAt: now,
        priceEur: nextPrice,
        coldRentEur: row.offer === "rent" ? nextPrice : row.coldRentEur,
        warmRentEur: row.warmRentEur,
        condoFeeEur: row.condoFeeEur,
        rawJson: JSON.stringify(withoutLongText(request.body)),
      }).run();
    });
    const stored = app.db.select().from(listings).where(eq(listings.id, row.id)).all()[0];
    const ctx = context();
    const detail = present(stored, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions, true);
    // A write never asks the service. With nothing cached for the point this is null and the desk reads the listing.
    const times = travel.cached()(stored);
    return { ...detail, nearby: nearby.view(stored), travelTimes: times.status === "pending" ? null : times, flood: flood.view(stored), heritage: heritage.view(stored, ctx.model) };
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
      return { created: false, ...present(refreshed, fresh.priceMap, fresh.past, fresh.model, fresh.copies, fresh.events, fresh.attachments, fresh.places, fresh.opinions) };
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
              .set(extractionColumns(extracted, units, current.unitsJson))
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
    const response = { created, ...present(stored, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions) };
    // Not awaited: the save answers before any image is downloaded.
    app.images.sync(id);
    return response;
  });
}
