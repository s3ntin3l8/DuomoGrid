import { eq } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { listings, settings } from "../db/schema.js";
import {
  isAiConfigured,
  type AgentToolDef,
  type EnvAiDefaults,
} from "../domain/ai.js";
import { analyze } from "../domain/analyze.js";
import { normalizeAssumptions, withoutHouseholdMoney } from "../domain/assumptions.js";
import { cohortRows, purchaseOf, rentAgainstBuy } from "../domain/compare.js";
import { hasUnits, parseUnitList, unitRentSum } from "../domain/units.js";
import { mergeExtractedFacts } from "../domain/describe.js";
import { priceHistoryOf } from "../domain/history.js";
import {
  buildDueDiligenceInquiry,
  refineInquiryWithLlm,
} from "../domain/inquiry.js";
import { maxOffer } from "../domain/max-offer.js";
import { energySourceOf } from "../domain/ingest.js";
import { fold } from "../domain/reference.js";
import { ENERGY_RATES, LISTING_STATUSES, STATES, TARGET_TYPES, type Assumptions, type ListingInput, type Provenance } from "../domain/types.js";
import {
  asBodenrichtwert,
  asInput,
  bodenrichtwertView,
  createListingPresenter,
  type LookupSwitches,
  extractionColumns,
  findingsFor,
  loadCurrentAiSettings,
  toCohort,
} from "../services/listing-view.js";
import { floodFact } from "../services/flood.js";
import { heritageFact } from "../services/heritage.js";
import { applyListingPatch, checkListingPatch } from "../services/listing-patch.js";
import type { ChecklistProposalCollector } from "../services/checklist-proposal.js";
import type { EventProposalCollector } from "../services/event-proposal.js";
import {
  CHECKLIST_READ_TOOLS,
  CHECKLIST_WRITE_TOOLS,
  executeChecklistTool,
  PROPOSE_CHECKLIST_TOOL,
  proposeChecklist,
} from "./checklist-tools.js";
import { EVENT_READ_TOOLS, EVENT_WRITE_TOOLS, executeEventTool, PROPOSE_EVENT_TOOL, proposeEvent } from "./event-tools.js";
import { LISTING_CHANGES_SCHEMA } from "./listing-changes.js";
import { MAX_SOURCE_NOTE, PROPOSAL_SOURCES, type ProposalCollector } from "../services/listing-proposal.js";
import { extractDescriptionWithLlm } from "../services/description-extraction.js";
import { districtSaleBandFor } from "../services/district-band-file.js";
import { now as today } from "../services/clock.js";
import type { EncryptionService } from "../services/encryption.js";

type DbInstance = ReturnType<typeof getDb>;

export type AgentDeps = {
  db: DbInstance;
  encryption?: EncryptionService;
  envConfig?: EnvAiDefaults & LookupSwitches;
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
          enum: LISTING_STATUSES,
          description: "Filter by workflow status. won: bought or rented.",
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
        specialRepaymentEurYear: {
          type: "number",
          description: "Override the yearly special repayment (Sondertilgung) in EUR, 0 or more.",
        },
        secondLoanEur: {
          type: ["number", "null"],
          description: "Override: Amount of a second loan (KfW, building society, family) out of the borrowed total, in EUR. 0 or null is none.",
        },
        secondLoanInterestPercent: { type: "number", description: "Override: The second loan's yearly interest rate in percent." },
        secondLoanTermYears: { type: "number", description: "Override: The second loan's term in years, above 0." },
        secondLoanLabel: { type: ["string", "null"], description: "Override: Name of the second loan, at most 40 characters." },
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
  ...EVENT_READ_TOOLS,
  ...CHECKLIST_READ_TOOLS,
];

const WRITE_TOOLS: AgentToolDef[] = [
  {
    name: "update_listing",
    description:
      "Update a saved listing's workflow status, notes, the offer made, the price agreed on, the reason for passing, the renovation budget, whether the condo fee includes heating, the owner's figures for the value estimate, the units of a multi-family house, a plot's planned living area, the map point, the offline mark, or corrected facts such as price, area, address, years, condo fee, commission, heating and energy figures. Only the keys sent are changed.",
    inputSchema: {
      ...LISTING_CHANGES_SCHEMA,
      properties: {
        id: { type: "string", description: "The listing UUID." },
        ...LISTING_CHANGES_SCHEMA.properties,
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
        specialRepaymentEurYear: {
          type: "number",
          description: "Yearly special repayment (Sondertilgung) in EUR, 0 or more, paid at the end of each loan year.",
        },
        secondLoanEur: {
          type: ["number", "null"],
          description: "Amount of a second loan (KfW, building society, family) out of the borrowed total, in EUR. 0 or null is none.",
        },
        secondLoanInterestPercent: { type: "number", description: "The second loan's yearly interest rate in percent." },
        secondLoanTermYears: { type: "number", description: "The second loan's term in years, above 0." },
        secondLoanLabel: { type: ["string", "null"], description: "Name of the second loan, at most 40 characters." },
        notaryPercent: { type: "number" },
        registerPercent: { type: "number" },
        fallbackCommissionPercent: { type: "number" },
        monthlyBudgetEur: { type: ["number", "null"] },
        netIncomeEurMonth: {
          type: ["number", "null"],
          description: "The household's net income per month in EUR, above 0. null clears it. It is never read back.",
        },
        savingsEur: {
          type: ["number", "null"],
          description: "The household's savings in EUR, above 0. null clears it. It is never read back.",
        },
        targetEurPerM2: { type: ["number", "null"] },
        targetEurPerM2ByType: {
          type: "object",
          description:
            "The owner's target price in EUR per m² of living area for one property type, above 0; null clears it and the general targetEurPerM2 applies. Only the types named are changed.",
          properties: {
            apartment: { type: ["number", "null"] },
            house: { type: ["number", "null"] },
            multi: { type: ["number", "null"] },
          },
        },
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
        apartmentPropertyTaxEurYear: {
          type: "number",
          description: "Grundsteuer of an apartment you own, in EUR per year, 0 or more.",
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
  ...EVENT_WRITE_TOOLS,
  ...CHECKLIST_WRITE_TOOLS,
];

/** Offered to the desk's chat only, never over MCP: it writes nothing, and the owner applies what it proposes. */
const PROPOSE_TOOL: AgentToolDef = {
  name: "propose_listing_update",
  description:
    "Propose a change to a saved listing for the user to apply. Nothing is saved. Propose only figures that the listing, its description or the user states, and give a source for every field.",
  inputSchema: {
    type: "object",
    properties: {
      id: { type: "string", description: "The listing UUID." },
      changes: LISTING_CHANGES_SCHEMA,
      sources: {
        type: "array",
        description: "One entry for every field of `changes`.",
        items: {
          type: "object",
          properties: {
            field: { type: "string", description: "A key of `changes`, or `valuation.<key>` for each key under `valuation`." },
            source: { type: "string", enum: [...PROPOSAL_SOURCES] },
            note: { type: "string", maxLength: MAX_SOURCE_NOTE, description: "Where the figure is stated." },
          },
          required: ["field", "source", "note"],
        },
      },
    },
    required: ["id", "changes", "sources"],
  },
};

const READ_TOOL_NAMES = new Set(READ_TOOLS.map((tool) => tool.name));

export function getAgentTools(opts: { readOnly?: boolean; propose?: boolean } = {}): AgentToolDef[] {
  const tools = opts.readOnly ? READ_TOOLS : [...READ_TOOLS, ...WRITE_TOOLS];
  return opts.propose ? [...tools, PROPOSE_TOOL, PROPOSE_EVENT_TOOL, PROPOSE_CHECKLIST_TOOL] : tools;
}

/** The assumptions a tool hands back: the income and savings keys are left out, so an unset one is not implied. */
function readableAssumptions({ netIncomeEurMonth: _income, savingsEur: _savings, ...rest }: Assumptions) {
  return rest;
}

/** The desk's calculator inputs repeat the listing, so a model is not sent them. The banks' offers are the desk's alone. */
function forModel<T extends { analysisInputs: unknown; financingOffers: unknown }>({ analysisInputs: _inputs, financingOffers: _offers, ...detail }: T) {
  return detail;
}

export async function executeAgentTool(
  deps: AgentDeps,
  name: string,
  args: Record<string, unknown>,
  opts: {
    readOnly?: boolean;
    proposals?: ProposalCollector;
    eventProposals?: EventProposalCollector;
    checklistProposals?: ChecklistProposalCollector;
  } = {},
): Promise<{ result: unknown; summary: string }> {
  // Only a caller that collects proposals has the propose tools; for any other they do not exist.
  if (name === PROPOSE_EVENT_TOOL.name && opts.eventProposals) return proposeEvent(opts.eventProposals, args);
  if (name === PROPOSE_CHECKLIST_TOOL.name && opts.checklistProposals) return proposeChecklist(opts.checklistProposals, args);
  if (name === PROPOSE_TOOL.name && opts.proposals) {
    const proposed = opts.proposals.propose(args);
    if (!proposed.ok) return { result: { error: proposed.error }, summary: `Refused proposal: ${proposed.error}` };
    return {
      result: {
        fields: proposed.fields,
        note: proposed.fields.length
          ? "Proposed, not saved. The user has to apply it."
          : "Nothing would change: the listing already holds these values.",
      },
      summary: `Proposed ${proposed.fields.length} change(s)`,
    };
  }
  if (opts.readOnly && !READ_TOOL_NAMES.has(name)) {
    return {
      result: { error: `Tool "${name}" is not allowed in read-only mode.` },
      summary: `Blocked write tool ${name}`,
    };
  }
  const { db, encryption, envConfig } = deps;
  const event = executeEventTool(db, name, args);
  if (event) return event;
  const checklist = executeChecklistTool(db, name, args);
  if (checklist) return checklist;
  const presenter = createListingPresenter(db, envConfig ?? {});
  // Whatever a tool returns goes to a model, so no analysis here sees the household's income or savings.
  const stored = presenter.context();
  const ctx = { ...stored, model: withoutHouseholdMoney(stored.model) };

  if (name === "list_listings") {
    const allRows = db
      .select()
      .from(listings)
      .all()
      .map((row) => presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions));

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
    const detail = presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions, true);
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
      ...(typeof args.specialRepaymentEurYear === "number" ? { specialRepaymentEurYear: args.specialRepaymentEurYear } : {}),
      ...(args.secondLoanEur !== undefined ? { secondLoanEur: args.secondLoanEur } : {}),
      ...(typeof args.secondLoanInterestPercent === "number" ? { secondLoanInterestPercent: args.secondLoanInterestPercent } : {}),
      ...(typeof args.secondLoanTermYears === "number" ? { secondLoanTermYears: args.secondLoanTermYears } : {}),
      ...(args.secondLoanLabel !== undefined ? { secondLoanLabel: args.secondLoanLabel } : {}),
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
          heatingInCondoFee: row.heatingInCondoFee,
          coldRentFromUnits: unitRent != null,
          flood: floodFact(row, envConfig?.FLOOD_LOOKUP),
          heritage: heritageFact(row, ctx.model, envConfig?.HERITAGE_LOOKUP),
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
        purchase: purchaseOf(simulatedAnalysis, simulatedAssumptions.interestPercent),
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
      .map((row) => presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions, true));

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
    const presented = presenter.present(row, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions, "findings");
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
      result: { assumptions: readableAssumptions(ctx.model), states: STATES },
      summary: "Loaded current financing assumptions",
    };
  }

  if (name === "update_assumptions") {
    const rates = args.energyRates;
    // From the stored ones: the redacted model would erase the income and savings.
    const input: Record<string, unknown> = { ...stored.model, ...args };
    // energyRates is one object, so spreading args replaces it whole. A caller that sets
    // electricity must not wipe the gas rate they typed earlier. A value that is not an object
    // is ignored the same way: it must not reset the six rates to the shipped defaults.
    if (rates && typeof rates === "object" && !Array.isArray(rates)) {
      input.energyRates = { ...ctx.model.energyRates, ...rates };
    } else if ("energyRates" in args) {
      input.energyRates = { ...ctx.model.energyRates };
    }
    // The targets are one object too: naming the house target must not clear the apartment one.
    const targets = args.targetEurPerM2ByType;
    const namedTargets = targets && typeof targets === "object" && !Array.isArray(targets) ? (targets as Record<string, unknown>) : {};
    input.targetEurPerM2ByType = { ...ctx.model.targetEurPerM2ByType, ...namedTargets };
    const merged = normalizeAssumptions(input);
    // Normalizing would turn an impossible target into none and lose the stored one.
    if (TARGET_TYPES.some((type) => namedTargets[type] != null && merged.targetEurPerM2ByType[type] == null)) {
      return {
        result: { error: "A target price per m² must be above 0, or null." },
        summary: "Invalid target price",
      };
    }
    // Normalizing would turn an impossible amount into none and lose the stored one.
    if (args.secondLoanEur != null && merged.secondLoanEur == null) {
      return {
        result: { error: "The second loan's amount must be 0 or more, or null." },
        summary: "Invalid second loan",
      };
    }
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
    if (args.netIncomeEurMonth != null && merged.netIncomeEurMonth == null) {
      return {
        result: { error: "The net income must be above 0, or null." },
        summary: "Invalid net income",
      };
    }
    if (args.savingsEur != null && merged.savingsEur == null) {
      return {
        result: { error: "The savings must be above 0, or null." },
        summary: "Invalid savings",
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
      result: { assumptions: readableAssumptions(merged) },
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
    const { id: _id, ...changes } = args;
    const unknown = Object.keys(changes).find((key) => !Object.hasOwn(LISTING_CHANGES_SCHEMA.properties, key));
    const checked =
      unknown === undefined
        ? checkListingPatch(db, row, changes)
        : { ok: false as const, error: `update_listing has no field "${unknown}".` };
    if (!checked.ok) {
      return {
        result: { error: checked.error },
        summary: `Invalid listing update: ${checked.error}`,
      };
    }
    applyListingPatch(db, row, checked, {
      now: today().toISOString(),
      rawJson: JSON.stringify({ source: "mcp_update", priceEur: checked.priceChange?.to ?? null }),
    });

    const refreshed = db.select().from(listings).where(eq(listings.id, row.id)).all()[0];
    const freshCtx = presenter.context();
    const detail = presenter.present(refreshed, freshCtx.priceMap, freshCtx.past, withoutHouseholdMoney(freshCtx.model), freshCtx.copies, freshCtx.events, freshCtx.attachments, freshCtx.financingOffers, freshCtx.places, freshCtx.opinions, true);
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
      .set(extractionColumns(extracted, units, current))
      .where(eq(listings.id, row.id))
      .run();
    const refreshed = db.select().from(listings).where(eq(listings.id, row.id)).all()[0];
    const detail = presenter.present(refreshed, ctx.priceMap, ctx.past, ctx.model, ctx.copies, ctx.events, ctx.attachments, ctx.financingOffers, ctx.places, ctx.opinions, "findings");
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
