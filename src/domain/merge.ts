import { COLUMN_FACTS, correctionsAfterSave, parseCorrections, serializeCorrections, type FactColumns } from "./corrections.js";
import type { ExtraKey } from "./ingest.js";
import { precisionOf, samePoint } from "./point.js";
import type { ListingInput } from "./types.js";

export { precisionOf, samePoint };

/**
 * The rules that decide what a re-save of a listing writes. They are pure: the caller reads the
 * stored row and the latest price, and passes the timestamp in, so the same body always merges
 * to the same columns. The route only performs the reads, the writes and the HTTP response.
 */

/**
 * A stored row as far as the merge reads it. `ListingRow` satisfies this structurally, so the
 * domain module needs no Drizzle import.
 */
export type MergeExisting = {
  id: string;
  source: string;
  externalId: string | null;
  sourceUrl: string;
  offer: string;
  latitude: number | null;
  longitude: number | null;
  locationPrecision: string | null;
  brwStatus: string | null;
  brwZone: string | null;
  brwEurPerM2: number | null;
  brwStichtag: string | null;
  brwSource: string | null;
  street: string | null;
  notes: string;
  status: string;
  createdAt: string;
  offlineSince: string | null;
  coldRentEur: number | null;
  warmRentEur: number | null;
  condoFeeEur: number | null;
  listedAt: string | null;
  portalPreviousPriceEur: number | null;
  heatingSystem: string | null;
  energySource: string | null;
  parkingSpaces: number | null;
  parkingType: string | null;
  parkingPriceEur: number | null;
  bathrooms: number | null;
  bedrooms: number | null;
  availableFrom: string | null;
  applicationDeadline: string | null;
  buildingObligation: string | null;
  portalMarketEurPerM2: number | null;
  portalMarketLowEurPerM2: number | null;
  portalMarketHighEurPerM2: number | null;
  descriptionJson: string | null;
  detailsJson: string | null;
  imagesJson: string | null;
  llmExtractionJson: string | null;
  snippet: string;
  leasehold: boolean;
  monument: boolean;
  tenantOccupied: boolean;
  commissionPercent: number | null;
  commissionText: string | null;
  city: string;
  district: string | null;
  postalCode: string | null;
  state: string | null;
  propertyType: string;
  livingAreaM2: number | null;
  plotAreaM2: number | null;
  rooms: number | null;
  yearBuilt: number | null;
  yearRefurbished: number | null;
  energyClass: string | null;
  energyKwh: number | null;
  /** Which facts the user corrected, `listings.corrections_json`. */
  correctionsJson: string | null;
};

/** Columns for an insert. The merge returns these for a listing that is not stored yet. */
export type ListingWrite = {
  id: string;
  source: string;
  externalId: string | null;
  sourceUrl: string;
  offer: string;
  title: string;
  city: string;
  district: string | null;
  postalCode: string | null;
  state: string | null;
  street: string | null;
  latitude: number | null;
  longitude: number | null;
  locationPrecision: string | null;
  brwStatus: string | null;
  brwZone: string | null;
  brwEurPerM2: number | null;
  brwStichtag: string | null;
  brwSource: string | null;
  propertyType: string;
  livingAreaM2: number | null;
  plotAreaM2: number | null;
  rooms: number | null;
  yearBuilt: number | null;
  yearRefurbished: number | null;
  energyClass: string | null;
  energyKwh: number | null;
  energyCert: string | null;
  heating: string | null;
  condoFeeEur: number | null;
  coldRentEur: number | null;
  warmRentEur: number | null;
  depositEur: number | null;
  rentContract: string | null;
  commissionPercent: number | null;
  commissionText: string | null;
  condition: string | null;
  floor: string | null;
  featuresJson: string;
  snippet: string;
  leasehold: boolean;
  groundRentEur: number | null;
  monument: boolean;
  tenantOccupied: boolean;
  heatingSystem: string | null;
  energySource: string | null;
  parkingSpaces: number | null;
  parkingType: string | null;
  parkingPriceEur: number | null;
  bathrooms: number | null;
  bedrooms: number | null;
  availableFrom: string | null;
  applicationDeadline: string | null;
  buildingObligation: string | null;
  listedAt: string | null;
  portalPreviousPriceEur: number | null;
  portalMarketEurPerM2: number | null;
  portalMarketLowEurPerM2: number | null;
  portalMarketHighEurPerM2: number | null;
  descriptionJson: string | null;
  detailsJson: string | null;
  imagesJson: string | null;
  llmExtractionJson: string | null;
  notes: string;
  status: string;
  offlineSince: string | null;
  /** Only written for a listing with corrections. */
  correctionsJson?: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Columns for an update. A price check writes only the few it learned. */
export type ListingPatch = Partial<ListingWrite>;

export type MergeObservation = {
  priceEur: number | null;
  coldRentEur: number | null;
  warmRentEur: number | null;
  condoFeeEur: number | null;
};

export type MergeOptions = {
  /** `POST /listings?updateOnly=1`: a price check, not a save. */
  updateOnly: boolean;
  /** The newest observation's price, or null when the listing has none. */
  latestPrice: number | null;
  /** How many observations carry a price. Rows without one do not count. */
  seenPrices: number;
  now: string;
  /** Id for a row that is not stored yet. Passed in so the merge stays deterministic. */
  newId: string;
};

export type MergeResult =
  | { kind: "not-saved" }
  | { kind: "refused"; error: string }
  | { kind: "unchanged"; id: string; observation: null }
  | { kind: "insert"; id: string; row: ListingWrite; observation: MergeObservation | null }
  | { kind: "update"; id: string; row: ListingPatch; observation: MergeObservation | null };

/**
 * Upsert identity: `(source, externalId)`, or else an exact `sourceUrl` longer than 8 chars. A listing typed into the
 * desk has an id of its own, so its link never matches: two of them with one link stay two, and none overwrites a
 * portal's listing.
 */
export function findExisting<T extends { source: string; externalId: string | null; sourceUrl: string }>(
  rows: readonly T[],
  parsed: Pick<ListingInput, "source" | "externalId" | "sourceUrl">,
): T | undefined {
  return rows.find((row) => {
    if (parsed.externalId && row.externalId === parsed.externalId && row.source === parsed.source) return true;
    if (parsed.source === "manual" && parsed.externalId) return false;
    return Boolean(parsed.sourceUrl && parsed.sourceUrl.length > 8 && row.sourceUrl === parsed.sourceUrl);
  });
}

export type BrwColumns = {
  brwStatus: string | null;
  brwZone: string | null;
  brwEurPerM2: number | null;
  brwStichtag: string | null;
  brwSource: string | null;
};

/** The flood columns after the point moved or was cleared. A point that stays leaves them alone. */
export function clearedFlood() {
  return { floodStatus: null, floodLikelihood: null, floodCheckedAt: null };
}

/** The broadband columns, likewise. */
export function clearedBroadband() {
  return { broadbandJson: null, broadbandCheckedAt: null };
}

/** The heritage columns, likewise. */
export function clearedHeritage() {
  return { heritageJson: null, heritageCheckedAt: null };
}

export function clearedBrw(): BrwColumns {
  return { brwStatus: null, brwZone: null, brwEurPerM2: null, brwStichtag: null, brwSource: null };
}

export function keptBrw(row: Pick<MergeExisting, "brwStatus" | "brwZone" | "brwEurPerM2" | "brwStichtag" | "brwSource">): BrwColumns {
  return {
    brwStatus: row.brwStatus,
    brwZone: row.brwZone,
    brwEurPerM2: row.brwEurPerM2,
    brwStichtag: row.brwStichtag,
    brwSource: row.brwSource,
  };
}

/**
 * Columns a save may leave out: the fields added after the first extension release, and those a baupilot.com area page
 * cannot state. A save that lacks a key keeps the stored value, so a client that does not know the field never blanks
 * it. A save that carries the key, even as null, replaces it.
 */
function extras(
  listing: ListingInput,
  provided: ReadonlySet<ExtraKey>,
  existing: MergeExisting | undefined,
  takeEarlier: boolean,
) {
  const pick = <T>(key: ExtraKey, next: T, kept: T): T => (provided.has(key) || !existing ? next : kept);
  const nextDescriptionJson = pick(
    "description",
    listing.description ? JSON.stringify(listing.description) : null,
    existing?.descriptionJson ?? null,
  );
  const descriptionUnchanged = existing != null && nextDescriptionJson === existing.descriptionJson;
  return {
    snippet: pick("snippet", listing.snippet, existing?.snippet ?? ""),
    leasehold: pick("leasehold", listing.leasehold, existing?.leasehold ?? false),
    monument: pick("monument", listing.monument, existing?.monument ?? false),
    tenantOccupied: pick("tenantOccupied", listing.tenantOccupied, existing?.tenantOccupied ?? false),
    commissionPercent: pick("commissionPercent", listing.commissionPercent, existing?.commissionPercent ?? null),
    commissionText: pick("commissionText", listing.commissionText, existing?.commissionText ?? null),
    heatingSystem: pick("heatingSystem", listing.heatingSystem, existing?.heatingSystem ?? null),
    energySource: pick("energySource", listing.energySource, existing?.energySource ?? null),
    parkingSpaces: pick("parkingSpaces", listing.parkingSpaces, existing?.parkingSpaces ?? null),
    parkingType: pick("parkingType", listing.parkingType, existing?.parkingType ?? null),
    parkingPriceEur: pick("parkingPriceEur", listing.parkingPriceEur, existing?.parkingPriceEur ?? null),
    bathrooms: pick("bathrooms", listing.bathrooms, existing?.bathrooms ?? null),
    bedrooms: pick("bedrooms", listing.bedrooms, existing?.bedrooms ?? null),
    availableFrom: pick("availableFrom", listing.availableFrom, existing?.availableFrom ?? null),
    applicationDeadline: pick("applicationDeadline", listing.applicationDeadline, existing?.applicationDeadline ?? null),
    // An area page may only say that there is a duty ("ja"). That keeps the sentence a plot page stored.
    buildingObligation: pick(
      "buildingObligation",
      listing.buildingObligation?.toLowerCase() === "ja" ? (existing?.buildingObligation ?? listing.buildingObligation) : listing.buildingObligation,
      existing?.buildingObligation ?? null,
    ),
    listedAt: pick("listedAt", listing.listedAt, existing?.listedAt ?? null),
    // The portal's earlier price moves on with every cut. It only means "before this desk saw it" when it arrives with the
    // first sighting, so a later one is ignored: it is either already saved as an observation or cannot be placed.
    // The first one reported is kept.
    portalPreviousPriceEur: existing?.portalPreviousPriceEur ?? (takeEarlier ? listing.portalPreviousPriceEur : null),
    portalMarketEurPerM2: pick("portalMarketEurPerM2", listing.portalMarketEurPerM2, existing?.portalMarketEurPerM2 ?? null),
    portalMarketLowEurPerM2: pick("portalMarketLowEurPerM2", listing.portalMarketLowEurPerM2, existing?.portalMarketLowEurPerM2 ?? null),
    portalMarketHighEurPerM2: pick("portalMarketHighEurPerM2", listing.portalMarketHighEurPerM2, existing?.portalMarketHighEurPerM2 ?? null),
    descriptionJson: nextDescriptionJson,
    detailsJson: pick("details", listing.details.length ? JSON.stringify(listing.details) : null, existing?.detailsJson ?? null),
    imagesJson: pick("images", listing.images.length ? JSON.stringify(listing.images) : null, existing?.imagesJson ?? null),
    llmExtractionJson: descriptionUnchanged ? (existing?.llmExtractionJson ?? null) : null,
  };
}

/**
 * What a corrected listing keeps through a full save: the stored value of every fact with an entry, and the entries as
 * the save leaves them. A listing without corrections gets no column at all, so it merges as it always did.
 */
function keptCorrections(existing: MergeExisting | undefined, listing: ListingInput) {
  const stored = parseCorrections(existing?.correctionsJson);
  if (!existing || Object.keys(stored).length === 0) return { columns: {}, holdsPoint: false };
  const { corrections, held } = correctionsAfterSave(stored, existing, listing);
  const columns: Partial<Record<keyof FactColumns | "commissionText" | "correctionsJson", unknown>> = {};
  for (const fact of COLUMN_FACTS) {
    if (held.has(fact)) columns[fact] = existing[fact];
  }
  // The portal's wording would contradict the corrected figure.
  if (corrections.commissionPercent) columns.commissionText = null;
  if (held.has("point")) {
    columns.latitude = existing.latitude;
    columns.longitude = existing.longitude;
    columns.locationPrecision = precisionOf(existing.locationPrecision);
  }
  columns.correctionsJson = serializeCorrections(corrections);
  return { columns: columns as Partial<ListingWrite>, holdsPoint: held.has("point") };
}

/** A portal bot check answers an exposé URL before the page has loaded. That save names no listing data. */
function hasListingData(listing: ListingInput): boolean {
  return (
    listing.priceEur != null ||
    listing.coldRentEur != null ||
    listing.livingAreaM2 != null ||
    listing.plotAreaM2 != null ||
    listing.rooms != null
  );
}

const NO_LISTING_DATA =
  "The save has no price, rent, living area, plot area or rooms. The page has probably not loaded yet; nothing was stored.";

const PRICE_MISSING =
  "The save has no price, but the stored listing has one. The page has probably not loaded completely; nothing was stored.";

export function mergeIngest(
  existing: MergeExisting | undefined,
  listing: ListingInput,
  provided: ReadonlySet<ExtraKey>,
  opts: MergeOptions,
): MergeResult {
  if (opts.updateOnly) {
    // Opening an exposé must never save it. Auto-update only refreshes a listing that is already saved.
    if (!existing) return { kind: "not-saved" };
    // Auto-update is a price check. It writes what a price check learns and nothing else, so it can neither erase a
    // value a half-loaded page failed to read nor undo a correction the user made by hand.
    const seen = listing.priceEur;
    const priceChanged = seen != null && seen > 0 && opts.latestPrice !== seen;
    const listedAt = listing.listedAt ?? existing.listedAt;
    const earlier = existing.portalPreviousPriceEur ?? (opts.seenPrices <= 1 ? listing.portalPreviousPriceEur : null);
    // A save means the page is on the portal again.
    const wasOffline = existing.offlineSince != null;
    if (!wasOffline && !priceChanged && listedAt === existing.listedAt && earlier === existing.portalPreviousPriceEur) {
      return { kind: "unchanged", id: existing.id, observation: null };
    }
    return {
      kind: "update",
      id: existing.id,
      row: {
        listedAt,
        portalPreviousPriceEur: earlier,
        ...(wasOffline ? { offlineSince: null } : {}),
        // A rental's price is its cold rent, and analysis reads the column.
        ...(priceChanged && existing.offer === "rent" ? { coldRentEur: seen } : {}),
        updatedAt: opts.now,
      },
      observation: priceChanged
        ? {
            priceEur: seen,
            coldRentEur: existing.offer === "rent" ? seen : existing.coldRentEur,
            warmRentEur: existing.warmRentEur,
            condoFeeEur: existing.condoFeeEur,
          }
        : null,
    };
  }

  if (existing && !hasListingData(listing)) {
    return { kind: "refused", error: NO_LISTING_DATA };
  }

  const incomingPrice = listing.offer === "rent" ? listing.coldRentEur : listing.priceEur;
  if (existing && opts.latestPrice != null && incomingPrice == null && listing.priceOnRequest !== true) {
    return { kind: "refused", error: PRICE_MISSING };
  }

  const id = existing?.id ?? opts.newId;
  const incoming = listing.latitude != null && listing.longitude != null;
  // An approximate point from the portal never replaces a stored exact one (dragged or corrected by hand).
  const keepsExact =
    incoming &&
    listing.locationPrecision === "approximate" &&
    existing?.locationPrecision === "exact" &&
    existing.latitude != null &&
    existing.longitude != null;
  const located = incoming && !keepsExact;
  const nextLatitude = located ? listing.latitude : (existing?.latitude ?? null);
  const nextLongitude = located ? listing.longitude : (existing?.longitude ?? null);
  const corrected = keptCorrections(existing, listing);
  // A point the user moved or cleared stays, and so does what was looked up for it.
  const pointKept =
    existing != null && (corrected.holdsPoint || samePoint(existing.latitude, existing.longitude, nextLatitude, nextLongitude));
  const brw = pointKept ? keptBrw(existing) : clearedBrw();
  const extraCols = extras(listing, provided, existing, !existing || opts.seenPrices <= 1);
  const values: ListingWrite = {
    id,
    source: listing.source,
    externalId: listing.externalId,
    sourceUrl: listing.sourceUrl,
    offer: listing.offer,
    title: listing.title,
    city: listing.city,
    district: listing.district,
    postalCode: listing.postalCode,
    state: listing.state,
    street: listing.street ?? existing?.street ?? null,
    latitude: nextLatitude,
    longitude: nextLongitude,
    locationPrecision: located
      ? listing.locationPrecision === "approximate"
        ? "approximate"
        : "exact"
      : precisionOf(existing?.locationPrecision ?? null),
    propertyType: listing.propertyType,
    livingAreaM2: listing.livingAreaM2,
    plotAreaM2: listing.plotAreaM2,
    rooms: listing.rooms,
    yearBuilt: listing.yearBuilt,
    yearRefurbished: listing.yearRefurbished,
    energyClass: listing.energyClass,
    energyKwh: listing.energyKwh,
    energyCert: listing.energyCert,
    heating: listing.heating,
    condoFeeEur: listing.condoFeeEur,
    coldRentEur: listing.coldRentEur,
    warmRentEur: listing.warmRentEur,
    depositEur: listing.depositEur,
    rentContract: listing.rentContract,
    condition: listing.condition,
    floor: listing.floor,
    featuresJson: JSON.stringify(listing.features),
    groundRentEur: listing.groundRentEur,
    ...extraCols,
    ...brw,
    ...(pointKept ? {} : { ...clearedFlood(), ...clearedHeritage(), ...clearedBroadband() }),
    notes: existing?.notes ?? "",
    status: existing?.status ?? "open",
    offlineSince: null,
    createdAt: existing?.createdAt ?? opts.now,
    updatedAt: opts.now,
    ...corrected.columns,
  };
  // A new observation is written only when the price changed or the previous one was null.
  const observation =
    opts.latestPrice == null || opts.latestPrice !== listing.priceEur
      ? {
          priceEur: listing.priceEur,
          coldRentEur: listing.coldRentEur,
          warmRentEur: listing.warmRentEur,
          condoFeeEur: values.condoFeeEur,
        }
      : null;
  return existing
    ? { kind: "update", id, row: values, observation }
    : { kind: "insert", id, row: values, observation };
}
