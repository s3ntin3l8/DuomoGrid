import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, real, uniqueIndex, primaryKey, index } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  // Stored encrypted at rest via EncryptionService when DB_ENCRYPTION_KEY is set.
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** The people of the household: names for attribution, not accounts. `login` is the sign-in proxy's user name. */
export const people = sqliteTable(
  "people",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    login: text("login"),
    // The person's ntfy topic, which is its secret. Null means no notifications.
    ntfyTopic: text("ntfy_topic"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("people_name").on(sql`lower(${table.name})`),
    uniqueIndex("people_login").on(table.login),
  ],
);

export const listings = sqliteTable("listings", {
  id: text("id").primaryKey(),
  source: text("source").notNull(),
  externalId: text("external_id"),
  sourceUrl: text("source_url").notNull(),
  offer: text("offer").notNull(),
  title: text("title").notNull(),
  city: text("city").notNull().default(""),
  district: text("district"),
  postalCode: text("postal_code"),
  state: text("state"),
  street: text("street"),
  latitude: real("latitude"),
  longitude: real("longitude"),
  locationPrecision: text("location_precision"),
  brwStatus: text("brw_status"),
  brwZone: text("brw_zone"),
  brwEurPerM2: real("brw_eur_per_m2"),
  brwStichtag: text("brw_stichtag"),
  brwSource: text("brw_source"),
  // The BfG's mapped flood zones at the exact point: "none" or "mapped". A moved or cleared point empties all three.
  floodStatus: text("flood_status"),
  floodLikelihood: text("flood_likelihood"),
  floodCheckedAt: text("flood_checked_at"),
  // The BLfD's heritage map at the exact point: the JSON list of what protects it, empty when nothing was found.
  heritageJson: text("heritage_json"),
  heritageCheckedAt: text("heritage_checked_at"),
  // The Breitbandatlas at the exact point: the data date and the share class per speed, as JSON.
  broadbandJson: text("broadband_json"),
  broadbandCheckedAt: text("broadband_checked_at"),
  // Places nearby from OpenStreetMap, with the point they belong to and the date. Only the detail route writes it.
  nearbyJson: text("nearby_json"),
  propertyType: text("property_type").notNull(),
  livingAreaM2: real("living_area_m2"),
  plotAreaM2: real("plot_area_m2"),
  rooms: real("rooms"),
  yearBuilt: integer("year_built"),
  yearRefurbished: integer("year_refurbished"),
  energyClass: text("energy_class"),
  energyKwh: real("energy_kwh"),
  energyCert: text("energy_cert"),
  heating: text("heating"),
  condoFeeEur: real("condo_fee_eur"),
  coldRentEur: real("cold_rent_eur"),
  warmRentEur: real("warm_rent_eur"),
  depositEur: real("deposit_eur"),
  rentContract: text("rent_contract"),
  commissionPercent: real("commission_percent"),
  commissionText: text("commission_text"),
  condition: text("condition"),
  floor: text("floor"),
  featuresJson: text("features_json").notNull().default("[]"),
  snippet: text("snippet").notNull().default(""),
  leasehold: integer("leasehold", { mode: "boolean" }).notNull().default(false),
  groundRentEur: real("ground_rent_eur"),
  monument: integer("monument", { mode: "boolean" }).notNull().default(false),
  tenantOccupied: integer("tenant_occupied", { mode: "boolean" }).notNull().default(false),
  heatingSystem: text("heating_system"),
  energySource: text("energy_source"),
  parkingSpaces: integer("parking_spaces"),
  parkingType: text("parking_type"),
  parkingPriceEur: real("parking_price_eur"),
  bathrooms: integer("bathrooms"),
  bedrooms: integer("bedrooms"),
  availableFrom: text("available_from"),
  applicationDeadline: text("application_deadline"),
  buildingObligation: text("building_obligation"),
  listedAt: text("listed_at"),
  portalPreviousPriceEur: real("portal_previous_price_eur"),
  portalMarketEurPerM2: real("portal_market_eur_per_m2"),
  portalMarketLowEurPerM2: real("portal_market_low_eur_per_m2"),
  portalMarketHighEurPerM2: real("portal_market_high_eur_per_m2"),
  descriptionJson: text("description_json"),
  detailsJson: text("details_json"),
  imagesJson: text("images_json"),
  llmExtractionJson: text("llm_extraction_json"),
  // The household's own offer and reason for passing. Only PATCH writes these; a re-save leaves them.
  offerEur: integer("offer_eur"),
  offerMadeOn: text("offer_made_on"),
  offerAnswer: text("offer_answer"),
  counterEur: integer("counter_eur"),
  passReason: text("pass_reason"),
  // What was agreed on for a listing bought or rented: the price, or the cold rent, and the day. Only PATCH writes these.
  agreedPriceEur: integer("agreed_price_eur"),
  agreedOn: text("agreed_on"),
  // The owner's renovation budget for a purchase. Only PATCH writes it.
  renovationEur: real("renovation_eur"),
  // Whether the Hausgeld already holds the heating, as the owner says. Null when not known. Only PATCH writes it.
  heatingInCondoFee: integer("heating_in_condo_fee", { mode: "boolean" }),
  // The living area of the house the owner would build on a plot. Only PATCH writes it.
  plannedLivingAreaM2: real("planned_living_area_m2"),
  // What the owner knows for the value estimate and the exposé does not say. Only PATCH writes it.
  valuationJson: text("valuation_json"),
  // The units of a multi-family house and whether the user has edited them. Only PATCH and an extraction write it.
  unitsJson: text("units_json"),
  // The facts the user corrected, each with what the portal last stated. Only PATCH and a full save write it.
  correctionsJson: text("corrections_json"),
  // The main listing this one is the same home as. Only the duplicate routes write it; a re-save leaves it.
  duplicateOf: text("duplicate_of"),
  // When the desk was first told that the listing left the portal. A client's report or PATCH sets it; a save clears it.
  offlineSince: text("offline_since"),
  notes: text("notes").notNull().default(""),
  status: text("status").notNull().default("open"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Named snapshots of the assumptions. `body` is read back through `normalizeAssumptions`. */
export const assumptionSets = sqliteTable(
  "assumption_sets",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    body: text("body").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  // SQLite folds ASCII only; the route also compares names with full Unicode case folding.
  (table) => [uniqueIndex("assumption_sets_name").on(sql`lower(${table.name})`)],
);

export const observations = sqliteTable("observations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  listingId: text("listing_id")
    .notNull()
    .references(() => listings.id),
  seenAt: text("seen_at").notNull(),
  priceEur: real("price_eur"),
  coldRentEur: real("cold_rent_eur"),
  warmRentEur: real("warm_rent_eur"),
  condoFeeEur: real("condo_fee_eur"),
  rawJson: text("raw_json").notNull(),
});

/** Server copies of listing images. The file is `<IMAGE_DIR>/<listing_id>/<id>`, never a column. */
export const listingImages = sqliteTable(
  "listing_images",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id),
    url: text("url").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("listing_images_listing_url").on(table.listingId, table.url)],
);

/** The household's own files. The file is `<ATTACHMENT_DIR>/<listing_id>/<id>`; `name` is never part of a path. */
export const attachments = sqliteTable("attachments", {
  id: text("id").primaryKey(),
  listingId: text("listing_id")
    .notNull()
    .references(() => listings.id),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  bytes: integer("bytes").notNull(),
  createdAt: text("created_at").notNull(),
});

/** The financing offers banks and brokers made for a purchase. They change no analysis; a re-save keeps them. */
export const financingOffers = sqliteTable("financing_offers", {
  id: text("id").primaryKey(),
  listingId: text("listing_id")
    .notNull()
    .references(() => listings.id),
  lender: text("lender").notNull(),
  loanEur: real("loan_eur").notNull(),
  interestPercent: real("interest_percent").notNull(),
  fixedYears: integer("fixed_years").notNull(),
  /** The first year's repayment. */
  repaymentPercent: real("repayment_percent").notNull(),
  /** The bank's own monthly figure. */
  monthlyEur: real("monthly_eur"),
  /** `YYYY-MM-DD`. */
  validUntil: text("valid_until"),
  note: text("note"),
  createdAt: text("created_at").notNull(),
});

/** Viewings and deadlines the household entered. A re-save of the listing never touches them. */
export const listingEvents = sqliteTable("listing_events", {
  id: text("id").primaryKey(),
  listingId: text("listing_id")
    .notNull()
    .references(() => listings.id),
  kind: text("kind").notNull(),
  title: text("title"),
  /** A UTC ISO string, or `YYYY-MM-DD` when `allDay`. */
  startsAt: text("starts_at").notNull(),
  allDay: integer("all_day", { mode: "boolean" }).notNull().default(false),
  durationMinutes: integer("duration_minutes"),
  note: text("note").notNull().default(""),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/** The answers at a viewing. A standard question has a row only once it was touched. */
export const checklistItems = sqliteTable(
  "checklist_items",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id),
    /** The question's key; `null` for an entry of one's own. */
    key: text("key"),
    /** Only for an entry of one's own. */
    text: text("text"),
    state: text("state").notNull().default("open"),
    note: text("note").notNull().default(""),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("checklist_items_listing_key").on(table.listingId, table.key)],
);

/** What each person thinks of a listing. No row means "not rated yet". */
export const reactions = sqliteTable(
  "reactions",
  {
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id),
    personId: text("person_id")
      .notNull()
      .references(() => people.id),
    value: text("value", { enum: ["like", "unsure", "no"] }).notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.listingId, table.personId] })],
);

/** A person's comment on a listing: plain text, apart from the household's shared `listings.notes`. */
export const comments = sqliteTable("comments", {
  id: text("id").primaryKey(),
  listingId: text("listing_id")
    .notNull()
    .references(() => listings.id),
  personId: text("person_id")
    .notNull()
    .references(() => people.id),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/**
 * Cached travel times from a listing to a place of the household. Both coordinate pairs are kept, so that a moved
 * listing or place makes the row stale. `seconds` is `null` when there is no route.
 */
export const travelTimes = sqliteTable(
  "travel_times",
  {
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id),
    placeId: text("place_id").notNull(),
    mode: text("mode").notNull(),
    listingLatitude: real("listing_latitude").notNull(),
    listingLongitude: real("listing_longitude").notNull(),
    placeLatitude: real("place_latitude").notNull(),
    placeLongitude: real("place_longitude").notNull(),
    seconds: integer("seconds"),
    fetchedAt: text("fetched_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.listingId, table.placeId, table.mode] })],
);

/** Pairs a person said are different homes. The two ids are stored in sorted order. */
export const duplicateDismissals = sqliteTable(
  "duplicate_dismissals",
  {
    firstId: text("first_id")
      .notNull()
      .references(() => listings.id),
    secondId: text("second_id")
      .notNull()
      .references(() => listings.id),
  },
  (table) => [primaryKey({ columns: [table.firstId, table.secondId] })],
);

/** A conversation with the assistant, its person's own. The messages are in `ai_messages`. */
export const aiConversations = sqliteTable(
  "ai_conversations",
  {
    id: text("id").primaryKey(),
    personId: text("person_id")
      .notNull()
      .references(() => people.id),
    title: text("title").notNull(),
    /** What the latest question was about. */
    scope: text("scope", { enum: ["listing", "compare", "portfolio"] }).notNull(),
    /** The ids of those listings. One that was deleted since is left out when read. */
    listingIdsJson: text("listing_ids_json").notNull().default("[]"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("ai_conversations_person").on(table.personId, table.updatedAt)],
);

export const aiMessages = sqliteTable(
  "ai_messages",
  {
    conversationId: text("conversation_id")
      .notNull()
      .references(() => aiConversations.id),
    position: integer("position").notNull(),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    /** `[{ name, summary }]` of the tools an answer used. */
    toolCallsJson: text("tool_calls_json").notNull().default("[]"),
    createdAt: text("created_at").notNull(),
    /** Whether proposals came with the answer. The proposals themselves are not kept. */
    hadProposals: integer("had_proposals", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.conversationId, table.position] })],
);
