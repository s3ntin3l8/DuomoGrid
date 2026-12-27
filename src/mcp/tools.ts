import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings, observations, settings } from "../db/schema.js";
import {
  isAiConfigured,
  type AgentToolDef,
  type EnvAiDefaults,
} from "../domain/ai.js";
import { analyze } from "../domain/analyze.js";
import { normalizeAssumptions } from "../domain/assumptions.js";
import { cohortRows, purchaseOf, rentAgainstBuy } from "../domain/compare.js";
import { readRenovation } from "../domain/renovation.js";
import { hasUnits, parseUnitList, unitRentSum } from "../domain/units.js";
import { mergeExtractedFacts } from "../domain/describe.js";
import { OFFER_ANSWERS, PASS_REASONS, readOffer } from "../domain/offer.js";
import { readValuationPatch } from "../domain/valuation/inputs.js";
import { checkRentChoicePatch } from "../services/rent-index-store.js";
import { priceHistoryOf } from "../domain/history.js";
import {
  buildDueDiligenceInquiry,
  refineInquiryWithLlm,
} from "../domain/inquiry.js";
import { maxOffer } from "../domain/max-offer.js";
import { energySourceOf } from "../domain/ingest.js";
import { fold } from "../domain/reference.js";
import { ENERGY_RATES, STATES, type ListingInput, type Provenance } from "../domain/types.js";
import {
  asBodenrichtwert,
  asInput,
  bodenrichtwertView,
  createListingPresenter,
  extractionColumns,
  findingsFor,
  loadCurrentAiSettings,
  readFacts,
  toCohort,
} from "../routes/listings.js";
import { extractDescriptionWithLlm } from "../services/description-extraction.js";
import { districtSaleBandFor } from "../services/district-band-file.js";
import { now as today } from "../services/clock.js";
import type { EncryptionService } from "../services/encryption.js";

type DbInstance = ReturnType<typeof getDb>;

export type AgentDeps = {
  db: DbInstance;
  encryption?: EncryptionService;
  envConfig?: EnvAiDefaults;
};

const READ_TOOLS: AgentToolDef[] = [
  {
    name: "list_listings",
    description:
      "List saved buy and rent listings in DuomoGrid with their scores, verdicts, monthly costs, and key flags. Supports filtering by offer, status, city, minimum score, and maximum price.",
    inputSchema: {
      type: "object",
      properties: {
        offer: {
          type: "string",
          enum: ["buy", "rent"],
          description: "Filter by buy or rent.",
        },
        status: {
          type: "string",
          enum: ["open", "visit", "offer", "pass"],
          description: "Filter by workflow status.",
        },
        city: {
          type: "string",
          description: "Filter by city name (case- and umlaut-insensitive).",
        },
        minScore: {
          type: "number",
          description: "Minimum buy score (0-100).",
        },
        maxPriceEur: {
          type: "number",
          description: "Maximum asking price or cold rent in EUR.",
        },
      },
    },
  },
  {
    name: "get_listing",
    description:
      "Get the full detail, deterministic financial analysis, description findings, price history, cohort comparison, Bodenrichtwert, max-offer thresholds, and the value estimate (`valuation`, purchases of a home only) for one saved listing by ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "The listing UUID.",
        },
      },
      required: ["id"],
    },
  },
  {
    name: "simulate_analysis",
    description:
      "Run DuomoGrid's deterministic German real-estate calculator on a saved listing (or hypothetical parameters) with temporary what-if overrides (e.g. price discount, different interest rate, equity, condo fee, cold rent, or energy class) without modifying stored data.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Listing ID to use as the baseline.",
        },
        priceEur: {
          type: "number",
          description: "Override asking price in EUR.",
        },
        discountPercent: {
          type: "number",
          description:
            "Percentage discount off the listing's current price (e.g. 10 for 10% off). Ignored if priceEur is set.",
        },
        interestPercent: {
          type: "number",
          description: "Override annual loan interest rate in percent (e.g. 3.8).",
        },
        equityMode: {
          type: "string",
          enum: ["percent", "eur"],
          description: "Override whether equity is a percentage of price or fixed EUR.",
        },
        equityPercent: {
          type: "number",
          description: "Override equity percentage (when equityMode is percent).",
        },
        equityEur: {
          type: "number",
          description: "Override fixed equity in EUR (when equityMode is eur).",
        },
        termYears: {
          type: "number",
          description: "Override loan amortization term in years.",
        },
        fixedYears: {
          type: "number",
          description: "Override interest rate fixation period (Zinsbindung) in years.",
        },
        monthlyBudgetEur: {
          type: "number",
          description: "Override monthly budget in EUR.",
        },
        condoFeeEur: {
          type: "number",
          description: "Override monthly condo fee (Hausgeld) in EUR.",
        },
        coldRentEur: {
          type: "number",
          description: "Override monthly net cold rent in EUR (for gross yield).",
        },
        energyClass: {
          type: "string",
          enum: ["A+", "A", "B", "C", "D", "E", "F", "G", "H"],
          description: "Override energy efficiency class.",
        },
        energySource: {
          type: "string",
          description: "Override heating fuel (e.g. Wärmepumpe, Gas, Fernwärme, Pellets).",
        },
        yearRefurbished: {
          type: "number",
          description: "Override refurbishment year.",
        },
        renovationEur: {
          type: "number",
          description:
            "Override the renovation budget in EUR for a purchase (0 for none). It is added to cash to close and the loan, with no tax or fees on it.",
        },
      },
    },
  },
  {
    name: "compare_listings",
    description:
      "Compare multiple saved listings side-by-side on price per m², cash to close, monthly total, remaining debt after fixed-rate period, score, and rent-vs-buy horizon net wealth.",
    inputSchema: {
      type: "object",
      properties: {
        ids: {
          type: "array",
          items: { type: "string" },
          description:
            "Listing IDs to compare (2 to 5). If omitted, compares the top-scored buy listings.",
        },
      },
    },
  },
  {
    name: "generate_makler_inquiry",
    description:
      "Generate a due-diligence checklist (in English) and a copy-pasteable German inquiry message to the real-estate agent (Makler) based on missing fields and warning flags for a listing.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "The listing UUID.",
        },
        useLlm: {
          type: "boolean",
          description:
            "If true and an AI provider is configured, tailor the German message to nuances in the seller's text.",
        },
      },
      required: ["id"],
    },
  },
  {
    name: "get_assumptions",
    description:
      "Read the current financing, tax, upkeep, and horizon assumptions used across all listings.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

const WRITE_TOOLS: AgentToolDef[] = [
  {
    name: "update_listing",
    description:
      "Update a saved listing's workflow status (open, visit, offer, pass), notes, the offer made (offerEur, offerMadeOn, offerAnswer, counterEur), the reason for passing (passReason), the renovation budget (renovationEur), the owner's figures for the value estimate (valuation), or corrected facts (priceEur, livingAreaM2, plotAreaM2, rooms, city, district, state, propertyType, yearBuilt, energyClass).",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "The listing UUID.",
        },
        status: {
          type: "string",
          enum: ["open", "visit", "offer", "pass"],
        },
        notes: {
          type: "string",
          description: "User notes on the listing (up to 4000 chars).",
        },
        offerEur: {
          type: ["integer", "null"],
          description: "The amount offered in EUR, for purchases only. null clears it.",
        },
        offerMadeOn: {
          type: ["string", "null"],
          description: "The day the offer was made, YYYY-MM-DD. null clears it.",
        },
        offerAnswer: {
          type: ["string", "null"],
          enum: [...OFFER_ANSWERS, null],
        },
        counterEur: {
          type: ["integer", "null"],
          description: 'The counter-offer in EUR. Only with offerAnswer "countered"; send null when the answer changes.',
        },
        passReason: {
          type: ["string", "null"],
          enum: [...PASS_REASONS, null],
        },
        renovationEur: {
          type: ["number", "null"],
          description: "The owner's renovation budget in EUR, for purchases only. null clears it.",
        },
        valuation: {
          type: ["object", "null"],
          description:
            "What the owner knows for the value estimate, for purchases only. Merged key by key: null clears a key, and valuation: null clears all.",
          properties: {
            landEurPerM2: { type: ["number", "null"], description: "Land value in EUR per m² of land." },
            ownershipShare: { type: ["number", "null"], description: "Co-ownership share, above 0 and at most 1." },
            grossFloorAreaM2: { type: ["number", "null"] },
            outdoorWorksEur: { type: ["number", "null"] },
            kind: { type: ["string", "null"], enum: ["detached", "end", "middle", null] },
            storeys: { type: ["integer", "null"], enum: [1, 2, null] },
            cellar: { type: ["boolean", "null"] },
            attic: { type: ["string", "null"], enum: ["converted", "unconverted", "flat", null] },
            standardLevel: { type: ["number", "null"], description: "1 to 5, decimals allowed." },
            modernisationPoints: { type: ["integer", "null"], description: "0 to 20." },
            costMarketFactor: { type: ["number", "null"], description: "0.1 to 5." },
            yieldPercent: { type: ["number", "null"], description: "Above 0, at most 15." },
            rentEurPerM2: { type: ["number", "null"], description: "Monthly cold rent per m²." },
            parkingRentEur: { type: ["number", "null"], description: "Monthly rent of all parking spaces." },
            homes: { type: ["integer", "null"] },
            comparableEurPerM2: { type: ["number", "null"], description: "Sale price per m² of similar homes." },
            sourceNote: { type: ["string", "null"], description: "Where the figures come from, up to 200 chars." },
            rentIndex: {
              type: ["object", "null"],
              description:
                "The home's Mietspiegel features: the id of a stored rent index and the keys of the options that apply.",
              properties: { id: { type: "string" }, options: { type: "array", items: { type: "string" } } },
              required: ["id", "options"],
            },
          },
        },
        priceEur: { type: "number" },
        livingAreaM2: { type: "number" },
        plotAreaM2: { type: "number" },
        rooms: { type: "number" },
        city: { type: "string" },
        district: { type: "string" },
        state: { type: "string" },
        propertyType: {
          type: "string",
          enum: ["apartment", "house", "land", "multi", "other"],
        },
        yearBuilt: { type: "number" },
        energyClass: {
          type: "string",
          enum: ["A+", "A", "B", "C", "D", "E", "F", "G", "H"],
        },
      },
      required: ["id"],
    },
  },
  {
    name: "update_assumptions",
    description:
      "Update financing, heating, tax, upkeep, or horizon assumptions. A partial update is merged with the current ones, including a heating rate named on its own.",
    inputSchema: {
      type: "object",
      properties: {
        equityMode: { type: "string", enum: ["percent", "eur"] },
        equityPercent: { type: "number" },
        equityEur: { type: "number" },
        interestPercent: { type: "number" },
        termYears: { type: "number" },
        fixedYears: { type: "number" },
        notaryPercent: { type: "number" },
        registerPercent: { type: "number" },
        fallbackCommissionPercent: { type: "number" },
        monthlyBudgetEur: { type: ["number", "null"] },
        targetEurPerM2: { type: ["number", "null"] },
        defaultState: { type: ["string", "null"] },
        constructionCostIndex: {
          type: ["number", "null"],
          description: "Construction price index for residential buildings, 2010 = 100, from 50 to 500. null clears it.",
        },
        buildEurPerM2: {
          type: ["number", "null"],
          description: "The owner's price of building a house in EUR per m² of living area, above 0. null clears it.",
        },
        buildExtraPercent: {
          type: ["number", "null"],
          description:
            "The owner's ancillary building costs (survey, permits, connections, outdoor works) as a percentage of the building cost, 0 or more. null clears it.",
        },
        horizonYears: { type: "number" },
        equityReturnPercent: { type: "number" },
        appreciationPercent: { type: "number" },
        rentGrowthPercent: { type: "number" },
        energyRates: {
          type: "object",
          description:
            "Heating rates in euro per kWh, per fuel: electric, gas, district, oil, biomass, unknown. A rate set here becomes the caller's own and is never moved by a market refresh.",
          properties: {
            electric: { type: "number" },
            gas: { type: "number" },
            district: { type: "number" },
            oil: { type: "number" },
            biomass: { type: "number" },
            unknown: { type: "number" },
          },
        },
      },
    },
  },
  {
    name: "extract_listing_description",
    description:
      "Run LLM structured fact & finding extraction on a listing's German description and cache the result.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "The listing UUID.",
        },
      },
      required: ["id"],
    },
  },
];

const READ_TOOL_NAMES = new Set(READ_TOOLS.map((tool) => tool.name));

export function getAgentTools(opts: { readOnly?: boolean } = {}): AgentToolDef[] {
  return opts.readOnly ? READ_TOOLS : [...READ_TOOLS, ...WRITE_TOOLS];
}

/** The desk's calculator inputs repeat the listing, so a model is not sent them. */
function forModel<T extends { analysisInputs: unknown }>({ analysisInputs: _inputs, ...detail }: T) {
  return detail;
}

export async function executeAgentTool(
  deps: AgentDeps,
  name: string,
  args: Record<string, unknown>,
  opts: { readOnly?: boolean } = {},
): Promise<{ result: unknown; summary: string }> {
  if (opts.readOnly && !READ_TOOL_NAMES.has(name)) {
    return {
      result: { error: `Tool "${name}" is not allowed in read-only mode.` },
      summary: `Blocked write tool ${name}`,
    };
  }
  const { db, encryption, envConfig } = deps;
  const presenter = createListingPresenter(db);
  const ctx = presenter.context();

  if (name === "list_listings") {
    const allRows = db
      .select()
      .from(listings)
      .all()
      .map((row) => presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions));

    const offerFilter = typeof args.offer === "string" ? args.offer : null;
    const statusFilter = typeof args.status === "string" ? args.status : null;
    const cityFilter = typeof args.city === "string" && args.city.trim() ? fold(args.city) : null;
    const minScore = typeof args.minScore === "number" ? args.minScore : null;
    const maxPrice = typeof args.maxPriceEur === "number" ? args.maxPriceEur : null;

    const filtered = allRows
      .filter((row) => (offerFilter ? row.listing.offer === offerFilter : true))
      .filter((row) => (statusFilter ? row.status === statusFilter : true))
      .filter((row) => (cityFilter ? fold(row.listing.city).includes(cityFilter) : true))
      .filter((row) => (minScore != null ? (row.analysis.score ?? -1) >= minScore : true))
      .filter((row) =>
        maxPrice != null && row.listing.priceEur != null
          ? row.listing.priceEur <= maxPrice
          : true,
      )
      .sort((a, b) => (b.analysis.score ?? -1) - (a.analysis.score ?? -1));

    const items = filtered.map((row) => ({
      id: row.id,
      title: row.listing.title,
      offer: row.listing.offer,
      status: row.status,
      city: row.listing.city,
      district: row.listing.district,
      propertyType: row.listing.propertyType,
      priceEur: row.listing.priceEur,
      livingAreaM2: row.listing.livingAreaM2,
      rooms: row.listing.rooms,
      energyClass: row.listing.energyClass,
      score: row.analysis.score,
      verdict: row.analysis.verdict,
      pricePerLivingM2: row.analysis.pricePerLivingM2,
      worksEur: row.analysis.worksEur,
      cashToCloseEur: row.analysis.cashToCloseEur,
      monthlyTotal: row.analysis.monthlyTotal ?? row.analysis.monthlyPartial,
      monthlyComplete: row.analysis.monthlyTotal != null,
      topFlags: row.analysis.flags.slice(0, 4).map((f) => `${f.severity.toUpperCase()}: ${f.title}`),
    }));

    return {
      result: { count: items.length, listings: items },
      summary: `Listed ${items.length} matching listing(s)`,
    };
  }

  if (name === "get_listing") {
    const id = String(args.id ?? "").trim();
    const row = db.select().from(listings).where(eq(listings.id, id)).all()[0];
    if (!row) {
      return {
        result: { error: `Listing "${id}" not found.` },
        summary: `Listing ${id} not found`,
      };
    }
    const detail = presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions, true);
    return {
      result: forModel(detail),
      summary: `Loaded detail for "${detail.listing.title}"`,
    };
  }

  if (name === "simulate_analysis") {
    const id = typeof args.id === "string" ? args.id.trim() : "";
    const row = id ? db.select().from(listings).where(eq(listings.id, id)).all()[0] : undefined;
    if (id && !row) {
      return {
        result: { error: `Listing "${id}" not found.` },
        summary: `Listing ${id} not found`,
      };
    }

    const basePrice = row ? (ctx.priceMap.get(row.id) ?? null) : null;
    const baseInput: ListingInput = row
      ? asInput(row, basePrice)
      : {
          source: "manual",
          sourceUrl: "",
          externalId: null,
          title: "Hypothetical listing",
          offer: "buy",
          priceEur: typeof args.priceEur === "number" ? args.priceEur : 400000,
          livingAreaM2: typeof args.livingAreaM2 === "number" ? args.livingAreaM2 : 90,
          plotAreaM2: null,
          rooms: 3,
          city: typeof args.city === "string" ? args.city : "",
          district: null,
          postalCode: null,
          state: ctx.model.defaultState,
          street: null,
          latitude: null,
          longitude: null,
          locationPrecision: null,
          propertyType: "apartment",
          yearBuilt: 2000,
          yearRefurbished: null,
          energyClass: "C",
          energyKwh: null,
          energyCert: null,
          heating: null,
          condoFeeEur: 300,
          coldRentEur: null,
          warmRentEur: null,
          depositEur: null,
          rentContract: null,
          commissionPercent: null,
          commissionText: null,
          condition: null,
          floor: null,
          features: [],
          snippet: "",
          leasehold: false,
          groundRentEur: null,
          monument: false,
          tenantOccupied: false,
          heatingSystem: null,
          energySource: null,
          parkingSpaces: null,
          parkingType: null,
          parkingPriceEur: null,
          bathrooms: null,
          bedrooms: null,
          availableFrom: null,
          listedAt: null,
          portalPreviousPriceEur: null,
          portalMarketEurPerM2: null,
          portalMarketLowEurPerM2: null,
          portalMarketHighEurPerM2: null,
          description: null,
          details: [],
          images: [],
          applicationDeadline: null,
          buildingObligation: null,
        };

    const rawFindings = row
      ? findingsFor(row.descriptionJson, baseInput.description, row.llmExtractionJson)
      : { items: [], renovatedYear: null, heatingReplacedYear: null };
    const { analysed: baselineInput, filledFields } = mergeExtractedFacts(baseInput, rawFindings);
    // The same rent as `present()`.
    const unitRent = row && hasUnits(row) ? unitRentSum(parseUnitList(row.unitsJson).units) : null;
    if (unitRent != null) baselineInput.coldRentEur = unitRent;

    let nextPrice = baselineInput.priceEur;
    if (typeof args.priceEur === "number" && args.priceEur > 0) {
      nextPrice = args.priceEur;
    } else if (
      typeof args.discountPercent === "number" &&
      baselineInput.priceEur != null &&
      args.discountPercent > -100 &&
      args.discountPercent < 100
    ) {
      nextPrice = Math.round(baselineInput.priceEur * (1 - args.discountPercent / 100));
    }

    const simulatedInput: ListingInput = {
      ...baselineInput,
      priceEur: nextPrice,
      condoFeeEur:
        typeof args.condoFeeEur === "number" ? args.condoFeeEur : baselineInput.condoFeeEur,
      coldRentEur:
        typeof args.coldRentEur === "number" ? args.coldRentEur : baselineInput.coldRentEur,
      energyClass:
        typeof args.energyClass === "string" ? args.energyClass : baselineInput.energyClass,
      energySource:
        typeof args.energySource === "string"
          ? energySourceOf(args.energySource)
          : baselineInput.energySource,
      yearRefurbished:
        typeof args.yearRefurbished === "number"
          ? args.yearRefurbished
          : baselineInput.yearRefurbished,
    };

    const simulatedAssumptions = normalizeAssumptions({
      ...ctx.model,
      ...(typeof args.interestPercent === "number" ? { interestPercent: args.interestPercent } : {}),
      ...(typeof args.equityMode === "string" ? { equityMode: args.equityMode } : {}),
      ...(typeof args.equityPercent === "number" ? { equityPercent: args.equityPercent } : {}),
      ...(typeof args.equityEur === "number" ? { equityEur: args.equityEur } : {}),
      ...(typeof args.termYears === "number" ? { termYears: args.termYears } : {}),
      ...(typeof args.fixedYears === "number" ? { fixedYears: args.fixedYears } : {}),
      ...(args.monthlyBudgetEur !== undefined ? { monthlyBudgetEur: args.monthlyBudgetEur } : {}),
    });

    const market = row
      ? {
          bodenrichtwert: asBodenrichtwert(bodenrichtwertView(row, ctx.model)),
          districtSaleBand: districtSaleBandFor({
            offer: row.offer,
            propertyType: row.propertyType,
            city: row.city,
            district: row.district,
            state: row.state,
          }),
          findings: rawFindings.items,
          heatingReplacedYear: rawFindings.heatingReplacedYear,
          energySourceFromDescription: filledFields.includes("energySource"),
          leaseholdFromDescription: filledFields.includes("leasehold"),
          history: priceHistoryOf({
            observations: ctx.past.get(row.id) ?? [],
            portalPreviousPriceEur: row.portalPreviousPriceEur,
            listedAt: row.listedAt,
            createdAt: row.createdAt,
            now: today(),
          }),
          nowYear: today().getFullYear(),
          now: today().toISOString(),
          worksEur: row.renovationEur,
          coldRentFromUnits: unitRent != null,
        }
      : {};

    // A fuel the caller overrides did not come from the description.
    const simulatedMarket = {
      ...market,
      ...(typeof args.energySource === "string" ? { energySourceFromDescription: false } : {}),
      ...(typeof args.coldRentEur === "number" ? { coldRentFromUnits: false } : {}),
      ...(typeof args.renovationEur === "number" && args.renovationEur >= 0 ? { worksEur: args.renovationEur } : {}),
    };
    const baselineAnalysis = analyze(baselineInput, ctx.model, market);
    const simulatedAnalysis = analyze(simulatedInput, simulatedAssumptions, simulatedMarket);
    const simulatedMaxOffer = maxOffer(simulatedInput, simulatedAssumptions, simulatedMarket);

    const saved = db
      .select()
      .from(listings)
      .all()
      .map((item) => ({ id: item.id, duplicateOf: item.duplicateOf, ...toCohort(item, ctx.priceMap.get(item.id) ?? null) }));
    // A hypothetical listing is linked to nothing.
    const everyone = cohortRows(row ?? { id: "", duplicateOf: null }, saved);
    const rentComparison = rentAgainstBuy(
      {
        offer: simulatedInput.offer,
        city: simulatedInput.city,
        propertyType: simulatedInput.propertyType,
        livingAreaM2: simulatedInput.livingAreaM2,
        priceEur: simulatedInput.priceEur,
        coldRentEur: simulatedInput.coldRentEur,
        purchase: purchaseOf(simulatedAnalysis),
        home: { listing: simulatedInput, nowYear: today().getFullYear() },
      },
      everyone,
      simulatedAssumptions,
    );

    const diff = (sim: number | null, base: number | null) =>
      sim != null && base != null ? Math.round((sim - base) * 100) / 100 : null;

    return {
      result: {
        listingTitle: baselineInput.title,
        baseline: {
          priceEur: baselineInput.priceEur,
          worksEur: baselineAnalysis.worksEur,
          cashToCloseEur: baselineAnalysis.cashToCloseEur,
          loanEur: baselineAnalysis.loanEur,
          monthlyDebt: baselineAnalysis.monthlyDebt,
          monthlyTotal: baselineAnalysis.monthlyTotal,
          remainingDebtEur: baselineAnalysis.remainingDebtEur,
          grossYield: baselineAnalysis.grossYield,
          monthlyAfterRentEur: baselineAnalysis.monthlyAfterRentEur,
          score: baselineAnalysis.score,
          verdict: baselineAnalysis.verdict,
        },
        simulated: {
          priceEur: simulatedInput.priceEur,
          interestPercent: simulatedAssumptions.interestPercent,
          equityEur: simulatedAnalysis.equityEur,
          worksEur: simulatedAnalysis.worksEur,
          cashToCloseEur: simulatedAnalysis.cashToCloseEur,
          extraEur: simulatedAnalysis.extraEur,
          loanEur: simulatedAnalysis.loanEur,
          monthlyDebt: simulatedAnalysis.monthlyDebt,
          monthlyHeating: simulatedAnalysis.monthlyHeating,
          monthlyCondoFee: simulatedAnalysis.monthlyCondoFee,
          monthlyTotal: simulatedAnalysis.monthlyTotal,
          remainingDebtEur: simulatedAnalysis.remainingDebtEur,
          refinanceMonthlyPlus1Eur: simulatedAnalysis.refinanceMonthlyPlus1Eur,
          refinanceMonthlyPlus2Eur: simulatedAnalysis.refinanceMonthlyPlus2Eur,
          grossYield: simulatedAnalysis.grossYield,
          monthlyAfterRentEur: simulatedAnalysis.monthlyAfterRentEur,
          score: simulatedAnalysis.score,
          verdict: simulatedAnalysis.verdict,
          flags: simulatedAnalysis.flags,
          maxOffer: simulatedMaxOffer,
          rentComparison,
        },
        deltas: {
          priceDeltaEur: diff(simulatedInput.priceEur, baselineInput.priceEur),
          cashToCloseDeltaEur: diff(simulatedAnalysis.cashToCloseEur, baselineAnalysis.cashToCloseEur),
          monthlyTotalDeltaEur: diff(simulatedAnalysis.monthlyTotal, baselineAnalysis.monthlyTotal),
          scoreDelta: diff(simulatedAnalysis.score, baselineAnalysis.score),
        },
      },
      summary: `Simulated "${baselineInput.title}" at ${simulatedInput.priceEur ?? "—"} EUR (${simulatedAssumptions.interestPercent}% interest) -> score ${simulatedAnalysis.score ?? "—"}, monthly ${simulatedAnalysis.monthlyTotal ?? simulatedAnalysis.monthlyPartial ?? "—"} EUR`,
    };
  }

  if (name === "compare_listings") {
    const requestedIds = Array.isArray(args.ids)
      ? args.ids.map((id) => String(id).trim()).filter(Boolean)
      : [];
    const allRows = db
      .select()
      .from(listings)
      .all()
      .map((row) => presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions, true));

    const selected =
      requestedIds.length > 0
        ? requestedIds
            .map((id) => allRows.find((row) => row.id === id))
            .filter((row): row is NonNullable<typeof row> => Boolean(row))
        : allRows
            .filter((row) => row.listing.offer === "buy")
            .sort((a, b) => (b.analysis.score ?? -1) - (a.analysis.score ?? -1))
            .slice(0, 3);

    const comparison = selected.map((row) => ({
      id: row.id,
      title: row.listing.title,
      city: row.listing.city,
      offer: row.listing.offer,
      propertyType: row.listing.propertyType,
      priceEur: row.listing.priceEur,
      livingAreaM2: row.listing.livingAreaM2,
      pricePerLivingM2: row.analysis.pricePerLivingM2,
      worksEur: row.analysis.worksEur,
      cashToCloseEur: row.analysis.cashToCloseEur,
      loanEur: row.analysis.loanEur,
      monthlyDebt: row.analysis.monthlyDebt,
      monthlyTotal: row.analysis.monthlyTotal ?? row.analysis.monthlyPartial,
      remainingDebtEur: row.analysis.remainingDebtEur,
      score: row.analysis.score,
      verdict: row.analysis.verdict,
      maxOffer: row.maxOffer,
      rentComparison: row.rentComparison,
      flags: row.analysis.flags.map((f) => `${f.severity}: ${f.title}`),
    }));

    return {
      result: { count: comparison.length, compared: comparison },
      summary: `Compared ${comparison.length} listing(s)`,
    };
  }

  if (name === "generate_makler_inquiry") {
    const id = String(args.id ?? "").trim();
    const row = db.select().from(listings).where(eq(listings.id, id)).all()[0];
    if (!row) {
      return {
        result: { error: `Listing "${id}" not found.` },
        summary: `Listing ${id} not found`,
      };
    }
    const presented = presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions, "findings");
    const aiSettings = loadCurrentAiSettings(db, envConfig, encryption);
    const inquiry =
      args.useLlm === true && isAiConfigured(aiSettings)
        ? await refineInquiryWithLlm(aiSettings, {
            listing: presented.listing as ListingInput,
            analysis: presented.analysis as ReturnType<typeof analyze>,
            findings: presented.descriptionFindings,
          })
        : buildDueDiligenceInquiry({
            listing: presented.listing as ListingInput,
            analysis: presented.analysis as ReturnType<typeof analyze>,
            findings: presented.descriptionFindings,
          });
    return {
      result: inquiry,
      summary: `Generated ${inquiry.checklist.length} due-diligence questions for "${presented.listing.title}"`,
    };
  }

  if (name === "get_assumptions") {
    return {
      result: { assumptions: ctx.model, states: STATES },
      summary: "Loaded current financing assumptions",
    };
  }

  if (name === "update_assumptions") {
    const rates = args.energyRates;
    const input: Record<string, unknown> = { ...ctx.model, ...args };
    // energyRates is one object, so spreading args replaces it whole. A caller that sets
    // electricity must not wipe the gas rate they typed earlier. A value that is not an object
    // is ignored the same way: it must not reset the six rates to the shipped defaults.
    if (rates && typeof rates === "object" && !Array.isArray(rates)) {
      input.energyRates = { ...ctx.model.energyRates, ...rates };
    } else if ("energyRates" in args) {
      input.energyRates = { ...ctx.model.energyRates };
    }
    const merged = normalizeAssumptions(input);
    // Normalizing would turn an impossible index into none and lose the stored one.
    if (args.constructionCostIndex != null && merged.constructionCostIndex == null) {
      return {
        result: { error: "The construction price index must be from 50 to 500 (2010 = 100), or null." },
        summary: "Invalid construction price index",
      };
    }
    if (args.buildEurPerM2 != null && merged.buildEurPerM2 == null) {
      return {
        result: { error: "The building price per m² must be above 0, or null." },
        summary: "Invalid building price",
      };
    }
    if (args.buildExtraPercent != null && merged.buildExtraPercent == null) {
      return {
        result: { error: "The ancillary building costs must be 0 percent or more, or null." },
        summary: "Invalid ancillary building costs",
      };
    }
    // A value the caller set is the caller's own, so a market refresh never overwrites it. A value
    // that was following the market keeps following it only when the caller left it alone.
    const own: Provenance = { source: "user", asOf: null, note: null };
    if (args.interestPercent !== undefined) merged.interestProvenance = own;
    if (args.notaryPercent !== undefined) merged.notaryProvenance = own;
    if (args.registerPercent !== undefined) merged.registerProvenance = own;
    if (args.fallbackCommissionPercent !== undefined) merged.commissionProvenance = own;
    if (args.constructionCostIndex != null) merged.constructionCostIndexProvenance = own;
    // Only the rates the caller named become theirs. The ones they left out keep their value and origin.
    if (rates && typeof rates === "object" && !Array.isArray(rates)) {
      const body = rates as Record<string, unknown>;
      merged.energyRates = { ...merged.energyRates };
      for (const rate of ENERGY_RATES) {
        if (body[rate] === undefined) continue;
        merged.energyRates[`${rate}Provenance`] = own;
      }
    }
    const value = JSON.stringify(merged);
    const existing = db.select().from(settings).where(eq(settings.key, "assumptions")).all()[0];
    if (existing) {
      db.update(settings).set({ value }).where(eq(settings.key, "assumptions")).run();
    } else {
      db.insert(settings).values({ key: "assumptions", value }).run();
    }
    return {
      result: { assumptions: merged },
      summary: "Updated financing assumptions",
    };
  }

  if (name === "update_listing") {
    const id = String(args.id ?? "").trim();
    const row = db.select().from(listings).where(eq(listings.id, id)).all()[0];
    if (!row) {
      return {
        result: { error: `Listing "${id}" not found.` },
        summary: `Listing ${id} not found`,
      };
    }
    const parsed = readFacts(args);
    if (!parsed.ok) {
      return {
        result: { error: parsed.error },
        summary: `Invalid listing update: ${parsed.error}`,
      };
    }
    const facts = parsed.facts;
    const offered = readOffer(args, row);
    if (!offered.ok) {
      return {
        result: { error: offered.error },
        summary: `Invalid listing update: ${offered.error}`,
      };
    }
    const budgeted = readRenovation(args, row);
    if (!budgeted.ok) {
      return {
        result: { error: budgeted.error },
        summary: `Invalid listing update: ${budgeted.error}`,
      };
    }
    const valued = readValuationPatch(args, row);
    if (!valued.ok) {
      return {
        result: { error: valued.error },
        summary: `Invalid listing update: ${valued.error}`,
      };
    }
    const badChoice = checkRentChoicePatch(db, args, { ...row, ...facts });
    if (badChoice) {
      return {
        result: { error: badChoice },
        summary: `Invalid listing update: ${badChoice}`,
      };
    }
    const notes = typeof args.notes === "string" ? args.notes.slice(0, 4000) : row.notes;
    const nextStatus =
      typeof args.status === "string" && ["open", "visit", "offer", "pass"].includes(args.status)
        ? args.status
        : row.status;
    const now = today().toISOString();
    const priceTouched = facts.priceEur !== undefined;
    const nextPrice = facts.priceEur ?? null;
    const previousPrice = priceTouched ? (ctx.priceMap.get(row.id) ?? null) : null;
    const priceChanged = priceTouched && previousPrice !== nextPrice;

    db.transaction((tx) => {
      tx.update(listings)
        .set({
          notes,
          status: nextStatus,
          ...offered.changes,
          ...budgeted.changes,
          ...valued.changes,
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
        })
        .where(eq(listings.id, row.id))
        .run();
      if (!priceChanged) return;
      tx.insert(observations)
        .values({
          listingId: row.id,
          seenAt: now,
          priceEur: nextPrice,
          coldRentEur: row.offer === "rent" ? nextPrice : row.coldRentEur,
          warmRentEur: row.warmRentEur,
          condoFeeEur: row.condoFeeEur,
          rawJson: JSON.stringify({ source: "mcp_update", priceEur: nextPrice }),
        })
        .run();
    });

    const refreshed = db.select().from(listings).where(eq(listings.id, row.id)).all()[0];
    const freshCtx = presenter.context();
    const detail = presenter.present(refreshed, freshCtx.priceMap, freshCtx.past, freshCtx.model, freshCtx.copies, freshCtx.events, freshCtx.attachments, freshCtx.places, freshCtx.opinions, true);
    return {
      result: forModel(detail),
      summary: `Updated listing "${detail.listing.title}"`,
    };
  }

  if (name === "extract_listing_description") {
    const id = String(args.id ?? "").trim();
    const row = db.select().from(listings).where(eq(listings.id, id)).all()[0];
    if (!row) {
      return {
        result: { error: `Listing "${id}" not found.` },
        summary: `Listing ${id} not found`,
      };
    }
    const aiSettings = loadCurrentAiSettings(db, envConfig, encryption);
    if (!isAiConfigured(aiSettings)) {
      return {
        result: { error: "AI provider is not configured." },
        summary: "AI provider not configured",
      };
    }
    const input = asInput(row, ctx.priceMap.get(row.id) ?? null);
    const { units, ...extracted } = await extractDescriptionWithLlm(
      aiSettings,
      input.description,
      input.details,
      row.descriptionJson,
      undefined,
      hasUnits(row),
    );
    const current = db.select().from(listings).where(eq(listings.id, row.id)).all()[0];
    db.update(listings)
      .set(extractionColumns(extracted, units, current?.unitsJson ?? null))
      .where(eq(listings.id, row.id))
      .run();
    const refreshed = db.select().from(listings).where(eq(listings.id, row.id)).all()[0];
    const detail = presenter.present(refreshed, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.places, ctx.opinions, "findings");
    return {
      result: {
        id: detail.id,
        descriptionFindings: detail.descriptionFindings,
        analysis: detail.analysis,
      },
      summary: `Extracted ${detail.descriptionFindings?.items.length ?? 0} findings with ${aiSettings.model}`,
    };
  }

  return {
    result: { error: `Unknown tool "${name}".` },
    summary: `Unknown tool ${name}`,
  };
}
