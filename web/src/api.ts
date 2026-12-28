import type { AnalysisContext } from "../../src/domain/analyze";
import type { ListingInput } from "../../src/domain/types";
import { CatalogError, type Language } from "./i18n";
import { track } from "./reachability";
/** Where a number came from. `user` means the owner typed it, `market` that they accepted a published figure. */
export type Provenance = {
  source: "user" | "market" | "builtin";
  asOf: string | null;
  note: string | null;
};

export type EnergyRate = "electric" | "gas" | "district" | "oil" | "biomass" | "unknown";

/** The heating rate per fuel, and where each one came from. */
export type EnergyRateAssumptions = {
  electric: number;
  electricProvenance: Provenance;
  gas: number;
  gasProvenance: Provenance;
  district: number;
  districtProvenance: Provenance;
  oil: number;
  oilProvenance: Provenance;
  biomass: number;
  biomassProvenance: Provenance;
  unknown: number;
  unknownProvenance: Provenance;
};

export type Assumptions = {
  equityMode: "percent" | "eur";
  equityPercent: number;
  equityEur: number;
  interestPercent: number;
  interestProvenance: Provenance;
  termYears: number;
  fixedYears: number;
  specialRepaymentEurYear: number;
  secondLoanEur: number | null;
  secondLoanInterestPercent: number;
  secondLoanTermYears: number;
  secondLoanLabel: string | null;
  notaryPercent: number;
  notaryProvenance: Provenance;
  registerPercent: number;
  registerProvenance: Provenance;
  fallbackCommissionPercent: number;
  commissionProvenance: Provenance;
  energyRates: EnergyRateAssumptions;
  horizonYears: number;
  equityReturnPercent: number;
  appreciationPercent: number;
  rentGrowthPercent: number;
  maintenanceEurPerM2Year: number;
  propertyTaxEurYear: number;
  apartmentPropertyTaxEurYear: number;
  insuranceEurPerM2Year: number;
  monthlyBudgetEur: number | null;
  /** The household's net income per month and its savings. Null until entered. */
  netIncomeEurMonth: number | null;
  savingsEur: number | null;
  targetEurPerM2: number | null;
  targetEurPerM2ByType: { apartment: number | null; house: number | null; multi: number | null };
  defaultState: string | null;
  /** Construction price index for residential buildings, 2010 = 100. */
  constructionCostIndex: number | null;
  constructionCostIndexProvenance: Provenance;
  /** The owner's building price per m² of living area, and the ancillary costs as a share of it. Null until entered. */
  buildEurPerM2: number | null;
  buildExtraPercent: number | null;
};

/** What the desk can offer for a value, and why. */
export type Suggestion = {
  value: number;
  asOf: string;
  source: string;
  lowPercent: number | null;
  highPercent: number | null;
  preliminary: boolean;
  detail: string;
};

export type Suggestions = {
  interest: Suggestion | null;
  notary: Suggestion | null;
  register: Suggestion | null;
  commission: Suggestion | null;
  constructionCostIndex: Suggestion | null;
  /** The heating rate on offer per fuel. Only electricity, gas and oil have a published price. */
  energy: Partial<Record<EnergyRate, Suggestion>>;
};

export type MarketRateHistoryPoint = { period: string; percent: number };

export type MarketRates = {
  asOf: string;
  secured10yPercent: number | null;
  unsecured10yPercent: number | null;
  allNewPercent: number | null;
  floatingPercent: number | null;
  secured10yLowPercent: number | null;
  secured10yHighPercent: number | null;
  /** How many months the range covers. */
  secured10yRangeMonths: number;
  history: MarketRateHistoryPoint[];
  spreadPercent: number | null;
  source: string;
  preliminary: boolean;
  fetchedAt: string;
};

export type EnergyPrices = {
  asOf: string;
  electricityEurPerKwh: number | null;
  /** The period the electricity price belongs to. The two tables cover different spans. */
  electricityAsOf: string;
  gasEurPerKwh: number | null;
  /** The period the gas price belongs to. */
  gasAsOf: string;
  source: string;
  fetchedAt: string;
};

export type HeatingOilPrice = {
  eurPerKwh: number;
  eurPer1000Litres: number;
  asOf: string;
  source: string;
  fetchedAt: string;
};

export type ConstructionIndex = {
  /** 2010 = 100. */
  value: number;
  /** The quarter, as "YYYY-Qn". */
  asOf: string;
  source: string;
  fetchedAt: string;
};

export type MarketSnapshot = {
  rates: MarketRates | null;
  energy: EnergyPrices | null;
  oil: HeatingOilPrice | null;
  construction: ConstructionIndex | null;
  fetchedAt: string;
  note: string | null;
};

export type AssumptionsResponse = {
  assumptions: Assumptions;
  states: StateOption[];
  market: MarketSnapshot;
  suggestions: Suggestions;
};

/** A named snapshot of the assumptions, as the list shows it. */
export type AssumptionSet = {
  id: string;
  name: string;
  updatedAt: string;
  /** Every value the set holds, to tell whether it is the one in use. */
  assumptions: Assumptions;
  summary: {
    /** `null` when the set states its equity as a percentage. */
    equityEur: number | null;
    interestPercent: number;
    monthlyBudgetEur: number | null;
  };
};

export type StateOption = { id: string; name: string; tax: number };

export type Flag = {
  severity: "bad" | "warn" | "info" | "good";
  code: string;
  params: Record<string, string | number>;
  title: string;
  detail: string;
};

export type Subscore = {
  key: string;
  label: string;
  score: number;
  weight: number;
  note: string;
  noteCode: string | null;
  noteParams: Record<string, string | number>;
  applicable: boolean;
};

export type ChecklistState = "open" | "ok" | "problem";
export type ChecklistGroup = "all" | "apartment" | "house" | "land" | "rental" | "missing" | "own";

/** A line of the viewing checklist. `id` is null for an untouched question, `key` for an entry of one's own. */
export type ChecklistItem = {
  id: string | null;
  key: string | null;
  group: ChecklistGroup;
  text: string;
  state: ChecklistState;
  note: string;
  updatedAt: string | null;
};

export type EventKind = "viewing" | "deadline" | "other";

export type ListingEvent = {
  id: string;
  listingId: string;
  kind: EventKind;
  title: string | null;
  /** A UTC ISO string for a timed event, `YYYY-MM-DD` for an all-day one (never shift it by a time zone). */
  startsAt: string;
  allDay: boolean;
  durationMinutes: number | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  /** `portal` is computed from what the listing states and cannot be changed. */
  origin: "user" | "portal";
};

/** A row of `GET /events`: the event with the listing it belongs to. */
export type UpcomingEvent = ListingEvent & { listingTitle: string; city: string; street: string | null };

export type EventInput = {
  kind: EventKind;
  title?: string | null;
  startsAt: string;
  allDay?: boolean;
  durationMinutes?: number | null;
  note?: string;
};

/** One of the household's own files. */
export type Attachment = { id: string; name: string; mime: string; bytes: number; createdAt: string };

/** What a bank or broker offered. It is in no analysis. */
export type FinancingOfferInput = {
  lender: string;
  loanEur: number;
  interestPercent: number;
  fixedYears: number;
  repaymentPercent: number;
  monthlyEur: number | null;
  validUntil: string | null;
  note: string | null;
};

/** `computedMonthlyEur` is the annuity from the offer's own rate and repayment. */
export type FinancingOffer = FinancingOfferInput & { id: string; createdAt: string; computedMonthlyEur: number };

export type ReactionValue = "like" | "unsure" | "no";

/** One person's rating of a listing. */
export type Reaction = { personId: string; value: ReactionValue; updatedAt: string };

/** One person's comment on a listing. */
export type Comment = { id: string; personId: string; body: string; createdAt: string; updatedAt: string };

/** What the owner knows for the value estimate and the exposé does not say. */
export type ValuationInputs = {
  landEurPerM2: number | null;
  ownershipShare: number | null;
  grossFloorAreaM2: number | null;
  outdoorWorksEur: number | null;
  kind: "detached" | "end" | "middle" | null;
  storeys: 1 | 2 | null;
  cellar: boolean | null;
  attic: "converted" | "unconverted" | "flat" | null;
  standardLevel: number | null;
  modernisationPoints: number | null;
  costMarketFactor: number | null;
  yieldPercent: number | null;
  rentEurPerM2: number | null;
  parkingRentEur: number | null;
  homes: number | null;
  comparableEurPerM2: number | null;
  sourceNote: string | null;
  rentIndex: { id: string; options: string[] } | null;
};

export type ResolvedInput<T> = {
  value: T | null;
  origin: "owner" | "listing" | "bodenrichtwert" | "rentIndex" | "savedRentals" | "census2022" | "assumptions" | "default" | null;
  caveat?: string;
  count?: number;
};

export type ValuationMethod = "cost" | "comparison" | "income";

type ValueRange = { low: number | null; high: number | null };
type ComparisonSteps = { livingAreaM2: number; parkingEur: number | null };

/** The owner's copy of a city's Mietspiegel, as `GET /rent-indexes` returns it (`docs/rent-index.md`). */
export type RentIndex = {
  id: string;
  name: string;
  state: string;
  municipalities: string[];
  validFrom: string;
  validUntil: string;
  source: string;
  area: { min: number; max: number };
  base: { areaFrom: number; areaTo: number; yearFrom?: number; yearTo?: number; eurPerM2: number }[];
  groups: {
    key: string;
    label: string;
    choose: "one" | "any";
    options: { key: string; label: string; percent: number; yearFrom?: number; yearTo?: number; propertyTypes?: string[] }[];
  }[];
  spread?: { lowPercent: number; highPercent: number };
  centre?: { latitude: number; longitude: number };
};

export type RentIndexEstimate = {
  id: string;
  name: string;
  city: string;
  source: string;
  validFrom: string;
  validUntil: string;
  borrowed: boolean;
  rentLevel: { herePerM2: number; therePerM2: number; differencePercent: number; warning: boolean } | null;
  ignored: string[];
  expired: boolean;
} & (
  | {
      value: number;
      /** For the whole living area. */
      monthlyEur: number;
      baseEurPerM2: number;
      percentages: { group: string; groupLabel: string; key: string; label: string; percent: number }[];
      totalPercent: number;
      spread: { lowEurPerM2: number; highEurPerM2: number; lowPercent: number; highPercent: number } | null;
      assumed: { key: string; label: string }[];
    }
  | { value: null; reason: string }
);

export type Valuation = {
  inputs: { [K in keyof ValuationInputs]: ResolvedInput<NonNullable<ValuationInputs[K]>> } & {
    plotAreaM2: ResolvedInput<number>;
    livingAreaM2: ResolvedInput<number>;
    age: ResolvedInput<number>;
    constructionCostIndex: ResolvedInput<number>;
  };
  rentIndex: RentIndexEstimate | null;
  modernisationPointsNeeded: boolean;
  cost:
    | {
        value: number;
        landEur: number;
        costFigureEurPerM2: number;
        newBuildCostEur: number;
        remainingLifeYears: number;
        ageFactor: number;
        buildingEur: number;
        outdoorWorksEur: number;
        outdoorWorksGiven: boolean;
        preliminaryEur: number;
        marketFactor: number;
        marketFactorSource: "owner" | "taxTable";
      }
    | { value: null; missing: string[] }
    | null;
  income:
    | {
        value: number;
        grossRentEur: number;
        costs: { year: number; administrationEur: number; upkeepEur: number; rentLossEur: number; totalEur: number };
        netRentEur: number;
        yieldPercent: number;
        yieldBasis: "owner" | "bewg";
        landValueEur: number;
        landReturnEur: number;
        buildingNetRentEur: number;
        remainingLifeYears: number;
        annuityFactor: number;
        buildingValueEur: number;
        landReturnNotCovered: boolean;
      }
    | { value: null; missing: string[] }
    | null;
  comparison:
    | (ComparisonSteps & { basis: "owner"; value: number; eurPerM2: number; homeEur: number })
    | (ComparisonSteps & {
        basis: "salePrices";
        value: ValueRange;
        eurPerM2: ValueRange;
        homeEur: ValueRange;
        band: NonNullable<DeskListing["districtSaleBand"]>;
      })
    | (ComparisonSteps & { basis: "askingPrices"; value: number; eurPerM2: number; homeEur: number; count: number })
    | { value: null; missing: string[] }
    | null;
  lead: ValuationMethod | null;
  low: number | null;
  high: number | null;
  askingVsLeadPercent: number | null;
  reason: "leasehold" | "standIn" | null;
};

/** `read`: the revision the part was read at. `at`: the newest revision of anything in it, writes made here included. */
export type Stamp = { read: number; at: number };
export type OpinionStamps = { reactions: Stamp; thread: Stamp; count: Stamp };

export type DeskListing = {
  id: string;
  status: string;
  notes: string;
  /** The household's own offer, apart from the status. Null when nothing about an offer is stored. */
  offer: {
    eur: number | null;
    madeOn: string | null;
    answer: "waiting" | "countered" | "accepted" | "declined" | null;
    counterEur: number | null;
  } | null;
  passReason: "price" | "condition" | "location" | "gone" | "other" | null;
  /** For a listing bought the price, for one rented the cold rent. */
  agreedPriceEur: number | null;
  agreedOn: string | null;
  /** When the desk was first told that the listing left the portal (ISO instant). Null while it is not known to be gone. */
  offlineSince: string | null;
  /** The owner's renovation budget for a purchase. Null when none is entered. */
  renovationEur: number | null;
  /** The owner's word on whether the condo fee includes heating. Null when not known. */
  heatingInCondoFee: boolean | null;
  /** The living area of the house planned on a plot. Null when none is entered. */
  plannedLivingAreaM2: number | null;
  /** When this desk first saved the listing. */
  createdAt: string;
  updatedAt: string;
  listing: {
    title: string;
    offer: "buy" | "rent";
    city: string;
    district: string | null;
    postalCode: string | null;
    state: string | null;
    street: string | null;
    latitude: number | null;
    longitude: number | null;
    locationPrecision: "exact" | "approximate" | null;
    source: string;
    sourceUrl: string;
    propertyType: string;
    priceEur: number | null;
    livingAreaM2: number | null;
    plotAreaM2: number | null;
    rooms: number | null;
    yearBuilt: number | null;
    energyClass: string | null;
    energyKwh: number | null;
    energyCert: string | null;
    heating: string | null;
    condoFeeEur: number | null;
    commissionPercent: number | null;
    commissionText: string | null;
    yearRefurbished: number | null;
    coldRentEur: number | null;
    warmRentEur: number | null;
    depositEur: number | null;
    rentContract: string | null;
    floor: string | null;
    condition: string | null;
    features: string[];
    leasehold: boolean;
    groundRentEur: number | null;
    snippet: string;
    heatingSystem: string | null;
    energySource: string | null;
    parkingSpaces: number | null;
    parkingType: "garage" | "underground" | "carport" | "outdoor" | "other" | null;
    parkingPriceEur: number | null;
    bathrooms: number | null;
    bedrooms: number | null;
    availableFrom: string | null;
    /** The last day to apply for a plot, `YYYY-MM-DD`. */
    applicationDeadline: string | null;
    buildingObligation: string | null;
    listedAt: string | null;
    portalPreviousPriceEur: number | null;
    portalMarketEurPerM2: number | null;
    portalMarketLowEurPerM2: number | null;
    portalMarketHighEurPerM2: number | null;
    /** Only on the detail route. The list returns null and []. */
    description: { object: string | null; furnishing: string | null; location: string | null; other: string | null } | null;
    details: { label: string; value: string }[];
    /** Only on the detail route; the list returns []. `copyPath` is the server's copy, null until it has one. */
    images: { url: string; caption: string | null; kind: "photo" | "floorplan"; copyPath: string | null }[];
  };
  /** The first photo, on the list as well, for the row thumbnail. */
  coverUrl: string | null;
  coverCopyPath: string | null;
  /** On every row: the list leaves the images out. */
  photoCount: number;
  floorPlanCount: number;
  /** Null on the list. Present once the detail route has answered. */
  descriptionFindings: {
    items: { key: string; label: string; snippet: string; year?: number; amountEur?: number }[];
    renovatedYear: number | null;
    heatingReplacedYear: number | null;
    filledFields?: string[];
    source?: "regex" | "llm";
    model?: string | null;
  } | null;
  /** The units of a multi-family house for sale. Null on the list and for every other listing. */
  units: { label: string; areaM2: number | null; coldRentEur: number | null; vacant: boolean; origin: "text" | "user" }[] | null;
  /** Whether `analysis` got the sum of the unit rents or the listing's own cold rent. Null where `units` is. */
  coldRentSource: "units" | "listing" | null;
  /** The facts the user corrected, each with what the portal last stated; `{}` when none. Null on the list. */
  corrections:
    | (Partial<
        Record<
          | "livingAreaM2" | "plotAreaM2" | "rooms" | "yearBuilt" | "condoFeeEur" | "commissionPercent" | "energyKwh" | "yearRefurbished",
          { portal: number | null }
        > &
          Record<
            "city" | "district" | "state" | "propertyType" | "energyClass" | "energySource" | "heatingSystem" | "street" | "postalCode",
            { portal: string | null }
          >
      > & {
        point?: { portal: { latitude: number; longitude: number; locationPrecision: "exact" | "approximate" | null } | null };
      })
    | null;
  /** Viewings and deadlines in order. Null on the list. */
  events: ListingEvent[] | null;
  /** The earliest one not yet over, on every row. */
  nextEvent: ListingEvent | null;
  /** On every row, past events included. */
  eventCount: number;
  /** The household's own files, oldest first. Null on the list. */
  attachments: Attachment[] | null;
  attachmentCount: number;
  /** The banks' offers in the order they were added. Null on the list. */
  financingOffers: FinancingOffer[] | null;
  financingOfferCount: number;
  /** The main listing this one is the same home as, or null. */
  duplicateOf: string | null;
  /** The listings linked to this one. */
  duplicates: string[];
  /** Listings that may be the same home. Null on the list. */
  duplicateCandidates: { id: string; reasons: string[] }[] | null;
  /** One per person who rated it, on every row. */
  reactions: Reaction[];
  /** Oldest first. Null on the list. */
  comments: Comment[] | null;
  /** The desk's own, never sent by the server: comments written here while `comments` was not read. */
  posted?: Comment[];
  commentCount: number;
  /** The server's revision of ratings and comments when this row was read. */
  opinionRevision: number;
  /** The desk's own: the revisions of the parts shown, where they are not all `opinionRevision`. */
  opinionStamps?: OpinionStamps;
  analysis: {
    pricePerLivingM2: number | null;
    pricePerPlotM2: number | null;
    rentPerM2: number | null;
    transferTaxPercent: number | null;
    transferTaxEur: number | null;
    notaryEur: number | null;
    registerEur: number | null;
    commissionPercent: number | null;
    commissionAssumed: boolean;
    commissionEur: number | null;
    parkingEur: number | null;
    parkingUnitEur: number | null;
    parkingSpaces: number | null;
    parkingSpacesAssumed: boolean;
    extraEur: number | null;
    /** The renovation budget, part of cash to close and the loan. */
    worksEur: number | null;
    cashToCloseEur: number | null;
    equityEur: number | null;
    loanEur: number | null;
    equityCoversCosts: boolean | null;
    fixedYears: number | null;
    remainingDebtEur: number | null;
    refinanceMonthlyPlus1Eur: number | null;
    refinanceMonthlyPlus2Eur: number | null;
    specialRepaymentEurYear: number;
    /** Null without a loan. */
    debtFreeAfterYears: number | null;
    /** The second loan's part of `loanEur`. Null without one. */
    secondLoan: { loanEur: number; monthlyEur: number; interestPercent: number; termYears: number; remainingDebtEur: number } | null;
    monthlyDebt: number | null;
    monthlyHeating: number | null;
    /** The heating is part of the condo fee, so `monthlyHeating` is in no sum. */
    heatingCountedInCondoFee: boolean;
    monthlyCondoFee: number | null;
    monthlyGroundRent: number | null;
    monthlyRunning: number | null;
    monthlyMaintenance: number | null;
    monthlyPropertyTax: number | null;
    monthlyInsurance: number | null;
    monthlyTotal: number | null;
    monthlyPartial: number | null;
    grossYield: number | null;
    monthlyRentEur: number | null;
    monthlyAfterRentEur: number | null;
    monthlyOwnShareEur: number | null;
    netYield: number | null;
    /** The monthly cost or warm rent as a percentage of the net income. Null when either is unknown. */
    incomeSharePercent: number | null;
    /** The savings less the cash a purchase takes besides the loan. Null without savings and for a rental. */
    reserveAfterPurchaseEur: number | null;
    score: number | null;
    scoreCappedByBudget: boolean;
    verdict: string;
    flags: Flag[];
    subscores: Subscore[];
    stateName: string | null;
    stateSource: "listing" | "postal" | "default" | null;
    benchmark: { label: string; eurPerM2: number } | null;
    benchmarkDeltaPct: number | null;
  };
  /**
   * What the server gave `analyze()`: the listing with the facts read from its description, and the market around it.
   * The calculator runs the same function on them. Null on the list.
   */
  analysisInputs: { listing: ListingInput; market: AnalysisContext } | null;
  observations: { seenAt: string; priceEur: number | null }[];
  priceHistory: {
    /** Oldest to newest. The portal's earlier price comes first, undated, when it adds something. */
    points: { priceEur: number; at: string | null; source: "portal" | "saved" }[];
    firstKnownPriceEur: number | null;
    currentPriceEur: number | null;
    totalChangeEur: number | null;
    totalChangePct: number | null;
    reductions: number;
    increases: number;
    lastChangeAt: string | null;
    startedAt: string;
    startedBasis: "portal" | "saved";
    daysOnMarket: number;
  };
  /** Null on the list. The detail route fills it for a buy listing. */
  maxOffer: { budgetPriceEur: number | null; scorePriceEur: number | null; scoreTarget: number } | null;
  /** An estimate, never part of the score. Null on the list, for rentals and for plots. */
  valuation: Valuation | null;
  /** The local comparative rent (Mietspiegel) per m² for a home like this rental. Null on the list, for a purchase and without a current index of its town with a spread. */
  localRentRange: { lowEurPerM2: number; highEurPerM2: number } | null;
  /** Plot plus house, for a bought plot on detail responses. Null when any input is unknown, and for everything else. */
  buildProject: {
    buildingEur: number;
    ancillaryEur: number;
    transferTaxEur: number;
    purchaseCostsEur: number;
    totalEur: number;
    equityEur: number;
    loanEur: number;
    monthlyDebt: number;
  } | null;
  cohort: { count: number; medianEurPerM2: number | null; deltaPct: number | null };
  rentComparison: {
    rentCount: number;
    medianColdRentEur: number | null;
    /** Null without a rent sample or when the cost of owning is incomplete. */
    horizon: {
      horizonYears: number;
      unrecoverableBuyMonthlyEur: number;
      averageRentMonthlyEur: number;
      homeValueEur: number;
      remainingDebtEur: number;
      netWealthBuyEur: number;
      netWealthRentEur: number;
      buyAdvantageEur: number;
    } | null;
    /** For a rental only: the similar home it is compared with. Null for a purchase. */
    similarHome: {
      saleCount: number;
      medianEurPerM2: number;
      priceEur: number;
      /** Loan and running costs, without heating. */
      monthlyEur: number;
      coldRentEur: number;
      cashTiedUpEur: number;
    } | null;
  } | null;
  bodenrichtwert: {
    status: "unknown" | "none" | "published" | "unpublished";
    zone: string | null;
    eurPerM2: number | null;
    stichtag: string | null;
  } | null;
  /** The land value service of the listing's state; `null` without a point or without a service. */
  bodenrichtwertService: { name: string; attribution: string | null } | null;
  districtSaleBand: {
    name: string;
    stateName: string;
    year: number;
    band: string;
    kind: "apartment" | "house" | "multi";
    group: "apartment" | "detached" | "terraced" | "smallMulti" | "largeMulti";
  } | null;
  /** Straight lines to the household's places, in metres. `null` without a point. */
  placeDistances: { placeId: string; meters: number }[] | null;
  /** Places from OpenStreetMap. `null` without a point, on the list, and until the detail route was asked. */
  nearby: Nearby | null;
  /** Travel times to the household's places. `null` where the server did not answer for them. */
  travelTimes: TravelTimes | null;
  /** The BfG's flood map at the exact point. `null` on the list, and until the detail route was asked. */
  flood: Flood | null;
  /** The BLfD's heritage map at the exact point, Bavaria only. `null` on the list, and until the detail route was asked. */
  heritage: Heritage | null;
  /** The Breitbandatlas at the exact point. `null` on the list, and until the detail route was asked. */
  broadband: Broadband | null;
};

export type BroadbandSpeed = "fibre" | "1000" | "200" | "100" | "50";

export type Broadband = {
  status: "off" | "needsExactPoint" | "pending" | "failed" | "ready";
  /** The share of the 100 m cell's households per speed. */
  shares: Record<BroadbandSpeed, "upTo10" | "over10" | "over50" | "over75" | "over95" | "noHouseholds"> | null;
  dataDate: string | null;
  checkedAt: string | null;
};

export type Heritage = {
  status: "off" | "notCovered" | "needsExactPoint" | "pending" | "failed" | "ready";
  /** Empty means nothing was found at the point. */
  items: { kind: "building" | "group" | "site"; id: string; name: string | null; address: string | null }[];
  checkedAt: string | null;
};

export type Flood = {
  status: "off" | "needsExactPoint" | "pending" | "failed" | "none" | "mapped";
  likelihood: "high" | "medium" | "low" | null;
  checkedAt: string | null;
};

export type TravelMode = "car" | "bicycle" | "foot";

export type TravelTimes = {
  status: "off" | "pending" | "ready" | "failed";
  /** `seconds` is `null` when there is no route. */
  items: { placeId: string; mode: TravelMode; seconds: number | null }[];
};

/** Mirrors the server's category table; each key has a `nearby.<key>` text. */
export const NEARBY_KEYS = ["supermarket", "bakery", "school", "kindergarten", "pharmacy", "doctor", "playground", "stop", "station"] as const;
export type NearbyKey = (typeof NEARBY_KEYS)[number];

export type NearbyPlace = { name: string | null; latitude: number; longitude: number; metres: number };

export type Nearby = {
  status: "off" | "pending" | "ready" | "failed";
  fetchedAt: string | null;
  /** `null` when this point has not been searched; an empty `places` means none within `radiusM`. */
  categories: { key: NearbyKey; label: string; radiusM: number; places: NearbyPlace[] }[] | null;
};

export type AuthSession = { mode: "token" | "proxy" };

const TOKEN_KEY = "duomo.token";

/** Bearer header, or nothing. An empty token must not send `Bearer `, or the proxy routes it past forward-auth. */
export function authHeaders(token: string): Record<string, string> {
  if (!token) return {};
  return { authorization: `Bearer ${token}` };
}

export function storedToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? "";
}

export function rememberToken(token: string) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

const PERSON_KEY = "duomo.person";

/** Who uses this device. It names an author and grants nothing, so "Lock" keeps it. */
export function storedPerson(): string {
  // Every request reads it, so a browser that refuses storage must not fail them all.
  try {
    return localStorage.getItem(PERSON_KEY) ?? "";
  } catch {
    return "";
  }
}

export function rememberPerson(id: string) {
  if (id) localStorage.setItem(PERSON_KEY, id);
  else localStorage.removeItem(PERSON_KEY);
}

/** A listing typed into the desk, as `POST /listings` takes it. */
export type NewListing = {
  source: "manual";
  externalId: string;
  sourceUrl: string;
  offer: "buy" | "rent";
  propertyType: string;
  title: string;
  /** The cold rent for a rental. */
  priceEur: number;
  city: string;
  postalCode?: string;
  street?: string;
  livingAreaM2?: number;
  plotAreaM2?: number;
  rooms?: number;
  yearBuilt?: number;
};

export class ApiError extends CatalogError {
  status: number;
  /** Without the server's own text the error says which status came back. */
  constructor(status: number, serverMessage?: string) {
    super(serverMessage ? { text: serverMessage } : { key: "api.requestFailed", params: { status } });
    this.status = status;
  }
}

async function request<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const person = storedPerson();
  const sent = track(path);
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        ...authHeaders(token),
        ...(person ? { "x-duomo-person": person } : {}),
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch (reason: unknown) {
    // A request given up on says nothing about the server.
    if (!init?.signal?.aborted) sent.end();
    throw reason;
  }
  sent.end(response.status);
  if (!response.ok) {
    let message: string | undefined;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new ApiError(response.status, message);
  }
  // A 204 has no body to read.
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function loadSession() {
  // A stalling proxy must not pin the desk on "Opening the desk…". The catch
  // falls back to the token gate.
  return request<AuthSession>("", "/auth/session", { signal: AbortSignal.timeout(3000) });
}

/** A one-time code for the QR code that connects a phone. Making one ends the one before. */
export function createPairCode(token: string) {
  return request<{ code: string; expiresAt: string }>(token, "/auth/pair-code", { method: "POST" });
}

export const exportPath = (format: "csv" | "json") => `/listings/export?format=${format}`;

/** The whole shortlist as a file. A plain link cannot send the token, so the desk fetches it and saves the blob. */
export async function exportListings(token: string, format: "csv" | "json"): Promise<{ blob: Blob; name: string }> {
  const path = exportPath(format);
  const sent = track(path);
  let response: Response;
  try {
    response = await fetch(path, { headers: authHeaders(token) });
  } catch (reason: unknown) {
    sent.end();
    throw reason;
  }
  sent.end(response.status);
  if (!response.ok) throw new ApiError(response.status);
  const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1];
  return { blob: await response.blob(), name: name ?? `duomogrid.${format}` };
}

export type Person = {
  id: string;
  name: string;
  login: string | null;
  notifications?: boolean;
  /** Only on the current person: their ntfy topic, and the server to subscribe on (`null` when notifications are off). */
  ntfyTopic?: string | null;
  ntfyUrl?: string | null;
};

export type PeopleResponse = {
  people: Person[];
  /** Who this request counts as. `login` comes from the sign-in proxy and beats the device's choice. */
  me: { id: string; basis: "login" | "device" } | null;
  proxyLogin: string | null;
};

export function loadPeople(token: string) {
  return request<PeopleResponse>(token, "/people");
}

export function addPerson(token: string, name: string) {
  return request<Person>(token, "/people", { method: "POST", body: JSON.stringify({ name }) });
}

export function savePerson(token: string, id: string, body: { name?: string; login?: string | null; notifications?: boolean }) {
  return request<Person>(token, `/people/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function removePerson(token: string, id: string) {
  return request<{ deleted: boolean }>(token, `/people/${id}`, { method: "DELETE" });
}

export function sendTestNotification(token: string) {
  return request<{ queued: boolean }>(token, "/people/me/notify-test", { method: "POST" });
}

export function loadCalendarFeed(token: string) {
  return request<{ enabled: boolean }>(token, "/events/feed");
}

/** A new feed address, which ends the old one. The server cannot say it again. */
export function createCalendarFeed(token: string) {
  return request<{ path: string }>(token, "/events/feed", { method: "POST" });
}

export function removeCalendarFeed(token: string) {
  return request<{ enabled: boolean }>(token, "/events/feed", { method: "DELETE" });
}

/** A place that matters to the household, such as where one of them works. */
export type Place = { id: string; name: string; latitude: number; longitude: number };

export function loadPlaces(token: string) {
  return request<{ places: Place[] }>(token, "/places");
}

/** The whole list at once. An entry without an id is a new one. */
export function savePlaces(token: string, places: (Omit<Place, "id"> & { id?: string })[]) {
  return request<{ places: Place[] }>(token, "/places", { method: "PUT", body: JSON.stringify({ places }) });
}

export function loadRentIndexes(token: string) {
  return request<RentIndex[]>(token, "/rent-indexes");
}

/** `body` is the file as read: the server checks it and says what is wrong. */
export function putRentIndex(token: string, id: string, body: unknown) {
  return request<RentIndex>(token, `/rent-indexes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) });
}

export function removeRentIndex(token: string, id: string) {
  return request<{ deleted: boolean }>(token, `/rent-indexes/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function loadListings(token: string) {
  return request<DeskListing[]>(token, "/listings");
}

export function loadListing(token: string, id: string, retryLookups = false) {
  return request<DeskListing>(token, `/listings/${id}${retryLookups ? "?retry=lookups" : ""}`);
}

export type ListingPatch = {
  notes?: string;
  status?: string;
  offline?: boolean;
  latitude?: number;
  longitude?: number;
  clearPoint?: boolean;
  livingAreaM2?: number | null;
  plotAreaM2?: number | null;
  rooms?: number | null;
  city?: string;
  district?: string | null;
  state?: string | null;
  propertyType?: string;
  yearBuilt?: number | null;
  energyClass?: string | null;
  priceEur?: number | null;
  condoFeeEur?: number | null;
  commissionPercent?: number | null;
  energySource?: string | null;
  heatingSystem?: string | null;
  energyKwh?: number | null;
  yearRefurbished?: number | null;
  street?: string | null;
  postalCode?: string | null;
  offerEur?: number | null;
  offerMadeOn?: string | null;
  offerAnswer?: NonNullable<DeskListing["offer"]>["answer"];
  counterEur?: number | null;
  passReason?: DeskListing["passReason"];
  agreedPriceEur?: number | null;
  agreedOn?: string | null;
  renovationEur?: number | null;
  heatingInCondoFee?: boolean | null;
  plannedLivingAreaM2?: number | null;
  /** The whole list. The server keeps the origin of an unchanged unit and marks every other one as the user's. */
  units?: Omit<NonNullable<DeskListing["units"]>[number], "origin">[];
  valuation?: Partial<ValuationInputs> | null;
};

export function saveListing(token: string, id: string, body: ListingPatch) {
  return request<DeskListing>(token, `/listings/${id}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function removeListing(token: string, id: string) {
  return request<{ deleted: boolean }>(token, `/listings/${id}`, { method: "DELETE" });
}

/** Says this listing is the same home as `of`, which becomes the main one; `null` undoes it. */
export function linkDuplicate(token: string, id: string, of: string | null) {
  return request<{ id: string; duplicateOf: string | null }>(token, `/listings/${id}/duplicate`, { method: "PUT", body: JSON.stringify({ of }) });
}

export function dismissDuplicate(token: string, id: string, other: string) {
  return request<{ dismissed: boolean }>(token, `/listings/${id}/duplicate/dismiss`, { method: "POST", body: JSON.stringify({ other }) });
}

export function createListing(token: string, body: NewListing) {
  return request<DeskListing & { created: boolean }>(token, "/listings", { method: "POST", body: JSON.stringify(body) });
}

/** The rating of whoever uses this device; `null` removes it. */
/** `personId` is who pressed: a save that waits its turn must not count for whoever uses the device by then. */
export function saveReaction(token: string, listingId: string, value: ReactionValue | null, personId: string) {
  return request<{ reaction: Reaction | null; opinionRevision: number }>(token, `/listings/${listingId}/reaction`, {
    method: "PUT",
    body: JSON.stringify({ value }),
    headers: { "x-duomo-person": personId },
  });
}

export function addComment(token: string, listingId: string, body: string, personId: string) {
  return request<Comment & { commentCount: number; opinionRevision: number }>(token, `/listings/${listingId}/comments`, { method: "POST", body: JSON.stringify({ body }), headers: { "x-duomo-person": personId } });
}

export function saveComment(token: string, listingId: string, commentId: string, body: string, personId: string) {
  return request<Comment & { opinionRevision: number }>(token, `/listings/${listingId}/comments/${commentId}`, {
    method: "PATCH",
    body: JSON.stringify({ body }),
    headers: { "x-duomo-person": personId },
  });
}

export function removeComment(token: string, listingId: string, commentId: string, personId: string) {
  return request<{ deleted: boolean; commentCount: number; opinionRevision: number }>(token, `/listings/${listingId}/comments/${commentId}`, { method: "DELETE", headers: { "x-duomo-person": personId } });
}

/** Without `from`, everything from the start of today in Europe/Berlin. */
export function loadEvents(token: string, from?: string) {
  return request<UpcomingEvent[]>(token, from ? `/events?from=${encodeURIComponent(from)}` : "/events");
}

export function addEvent(token: string, listingId: string, body: EventInput) {
  return request<ListingEvent>(token, `/listings/${listingId}/events`, { method: "POST", body: JSON.stringify(body) });
}

export function saveEvent(token: string, listingId: string, eventId: string, body: Partial<EventInput>) {
  return request<ListingEvent>(token, `/listings/${listingId}/events/${eventId}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function removeEvent(token: string, listingId: string, eventId: string) {
  return request<{ deleted: boolean }>(token, `/listings/${listingId}/events/${eventId}`, { method: "DELETE" });
}

export function loadChecklist(token: string, listingId: string) {
  return request<{ items: ChecklistItem[] }>(token, `/listings/${listingId}/checklist`);
}

export function putChecklistItem(token: string, listingId: string, key: string, body: { state: ChecklistState; note: string }) {
  return request<ChecklistItem>(token, `/listings/${listingId}/checklist/${key}`, { method: "PUT", body: JSON.stringify(body) });
}

export function addChecklistItem(token: string, listingId: string, text: string) {
  return request<ChecklistItem>(token, `/listings/${listingId}/checklist`, { method: "POST", body: JSON.stringify({ text }) });
}

export function patchChecklistItem(token: string, listingId: string, itemId: string, body: { state: ChecklistState; note: string }) {
  return request<ChecklistItem>(token, `/listings/${listingId}/checklist/${itemId}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function removeChecklistItem(token: string, listingId: string, itemId: string) {
  return request<{ deleted: boolean }>(token, `/listings/${listingId}/checklist/${itemId}`, { method: "DELETE" });
}

type ChecklistEntry = { state: ChecklistState; note: string };

export type ChecklistBatch = {
  /** A standard question is named by `key`, an entry of one's own by `id`. */
  answers?: (ChecklistEntry & ({ key: string } | { id: string }))[];
  add?: (ChecklistEntry & { text: string })[];
  remove?: string[];
};

/** Several changes at once, all or nothing. `added` holds the ids of the new entries. */
export function patchChecklist(token: string, listingId: string, body: ChecklistBatch) {
  return request<{ items: ChecklistItem[]; added: string[] }>(token, `/listings/${listingId}/checklist`, { method: "PATCH", body: JSON.stringify(body) });
}

export function addFinancingOffer(token: string, listingId: string, body: FinancingOfferInput) {
  return request<FinancingOffer>(token, `/listings/${listingId}/financing-offers`, { method: "POST", body: JSON.stringify(body) });
}

export function saveFinancingOffer(token: string, listingId: string, offerId: string, body: Partial<FinancingOfferInput>) {
  return request<FinancingOffer>(token, `/listings/${listingId}/financing-offers/${offerId}`, { method: "PATCH", body: JSON.stringify(body) });
}

export function removeFinancingOffer(token: string, listingId: string, offerId: string) {
  return request<{ deleted: boolean }>(token, `/listings/${listingId}/financing-offers/${offerId}`, { method: "DELETE" });
}

export function attachmentPath(listingId: string, attachmentId: string): string {
  return `/listings/${listingId}/attachments/${attachmentId}`;
}

export function renameAttachment(token: string, listingId: string, attachmentId: string, name: string) {
  return request<Attachment>(token, attachmentPath(listingId, attachmentId), { method: "PATCH", body: JSON.stringify({ name }) });
}

export function removeAttachment(token: string, listingId: string, attachmentId: string) {
  return request<{ deleted: boolean }>(token, attachmentPath(listingId, attachmentId), { method: "DELETE" });
}

/** The raw file as the body. `XMLHttpRequest`, because `fetch` reports no upload progress. The path is the desk's own. */
export function uploadAttachment(
  token: string,
  listingId: string,
  file: { body: Blob; name: string; type: string },
  onProgress: (fraction: number) => void,
): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/listings/${listingId}/attachments?name=${encodeURIComponent(file.name)}`);
    for (const [header, value] of Object.entries(authHeaders(token))) xhr.setRequestHeader(header, value);
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    const sent = track(`/listings/${listingId}/attachments`);
    xhr.onerror = () => {
      sent.end();
      reject(new CatalogError({ key: "files.uploadFailed" }));
    };
    xhr.onload = () => {
      sent.end(xhr.status);
      let body: (Partial<Attachment> & { error?: string }) | null = null;
      try {
        body = JSON.parse(xhr.responseText) as Partial<Attachment> & { error?: string };
      } catch {
        /* a proxy may answer with a page */
      }
      if (xhr.status === 201 && body?.id) resolve(body as Attachment);
      else reject(new ApiError(xhr.status, body?.error));
    };
    xhr.send(file.body);
  });
}

export function loadAssumptions(token: string) {
  return request<AssumptionsResponse>(token, "/assumptions");
}

export function saveAssumptions(token: string, assumptions: Assumptions, options?: { accept?: string[]; pin?: string[] }) {
  return request<AssumptionsResponse>(token, "/assumptions", {
    method: "PUT",
    body: JSON.stringify({
      ...assumptions,
      ...(options?.accept?.length ? { accept: options.accept } : {}),
      ...(options?.pin?.length ? { pin: options.pin } : {}),
    }),
  });
}

export function refreshMarketRates(token: string) {
  return request<AssumptionsResponse>(token, "/assumptions/refresh", { method: "POST" });
}

export function loadAssumptionSets(token: string) {
  return request<AssumptionSet[]>(token, "/assumptions/sets");
}

export function addAssumptionSet(token: string, name: string) {
  return request<AssumptionSet>(token, "/assumptions/sets", { method: "POST", body: JSON.stringify({ name }) });
}

export function saveAssumptionSet(token: string, id: string, body: { name?: string; fromCurrent?: true }) {
  return request<AssumptionSet>(token, `/assumptions/sets/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

export function removeAssumptionSet(token: string, id: string) {
  return request<void>(token, `/assumptions/sets/${id}`, { method: "DELETE" });
}

/** Copy a set's values into the live assumptions. */
export function activateAssumptionSet(token: string, id: string) {
  return request<AssumptionsResponse>(token, `/assumptions/sets/${id}/activate`, { method: "POST" });
}

export type AiProvider = "none" | "openai" | "anthropic";

export type AiSettingsPublic = {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  autoExtractOnSave: boolean;
  hasApiKey: boolean;
  apiKeyPreview: string | null;
  apiKeySource?: "db" | "env" | "none";
  configured: boolean;
  encryptionEnabled?: boolean;
};

export type AiSettingsUpdate = {
  provider?: AiProvider;
  baseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  model?: string;
  autoExtractOnSave?: boolean;
};

export type DueDiligenceInquiry = {
  checklist: {
    key: string;
    title: string;
    whyEnglish: string;
    questionGerman: string;
  }[];
  messageGerman: string;
  source: "deterministic" | "llm";
  model?: string | null;
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResponse = {
  reply: string;
  toolCalls: { name: string; args: Record<string, unknown>; summary: string }[];
  /** Changes the assistant proposes. Nothing is saved until the user applies them. */
  proposals: ListingProposal[];
  /** Viewings and deadlines the assistant proposes, likewise unsaved. */
  eventProposals: EventProposal[];
  checklistProposals: ChecklistProposal[];
  /** The saved conversation, or `null` when nothing was saved. */
  conversationId: string | null;
};

export type ConversationSummary = {
  id: string;
  /** The first question, shortened. */
  title: string;
  /** What the latest question was about. */
  scope: "listing" | "compare" | "portfolio";
  /** Its listings that are still saved, with their current titles. */
  listings: { id: string; title: string }[];
  createdAt: string;
  updatedAt: string;
};

export type ConversationMessage = ChatMessage & {
  position: number;
  toolCalls: { name: string; summary: string }[];
  /** Whether proposals came with the answer. The proposals themselves are not kept. */
  hadProposals: boolean;
  createdAt: string;
};

export type Conversation = ConversationSummary & { messages: ConversationMessage[] };

/** This person's saved conversations, newest change first. */
export function loadConversations(token: string) {
  return request<{ conversations: ConversationSummary[] }>(token, "/ai/conversations");
}

export function loadConversation(token: string, id: string) {
  return request<Conversation>(token, `/ai/conversations/${id}`);
}

export function removeConversation(token: string, id: string) {
  return request<{ deleted: boolean }>(token, `/ai/conversations/${id}`, { method: "DELETE" });
}

type ChecklistAnswer = Pick<ChecklistItem, "state" | "note">;

export type ChecklistProposal = {
  id: string;
  listingId: string;
  title: string;
  answers: {
    key: string | null;
    itemId: string | null;
    text: string;
    before: ChecklistAnswer;
    after: ChecklistAnswer;
    source: ListingProposal["fields"][number]["source"];
    note: string;
  }[];
  add: (ChecklistAnswer & { text: string; source: ListingProposal["fields"][number]["source"]; sourceNote: string })[];
};

export type EventProposalFields = Pick<ListingEvent, "kind" | "title" | "startsAt" | "allDay" | "durationMinutes" | "note">;

export type EventProposal = {
  id: string;
  listingId: string;
  title: string;
  /** Null for a new entry. */
  eventId: string | null;
  before: EventProposalFields | null;
  /** A valid body for `POST /listings/:id/events`, or for `PATCH` of `eventId`. */
  after: EventProposalFields;
  source: "listing" | "description" | "user";
  note: string;
};

export type ListingProposal = {
  id: string;
  listingId: string;
  title: string;
  /** `field` is a key of `changes`, or `valuation.<key>`. */
  fields: { field: string; before: unknown; after: unknown; source: "listing" | "description" | "user"; note: string }[];
  /** A valid body for `PATCH /listings/:id`. */
  changes: Record<string, unknown>;
};

export function loadAiSettings(token: string) {
  return request<AiSettingsPublic>(token, "/ai/settings");
}

export function saveAiSettings(token: string, body: AiSettingsUpdate) {
  return request<AiSettingsPublic>(token, "/ai/settings", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export type AiModel = { id: string; name: string };

export function loadAiModels(token: string, body: AiSettingsUpdate) {
  return request<{ models: AiModel[] }>(token, "/ai/models", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function testAiConnection(token: string, body?: AiSettingsUpdate) {
  return request<{ ok: boolean; model: string; latencyMs: number; error?: string }>(token, "/ai/test", {
    method: "POST",
    body: JSON.stringify(body ?? {}),
  });
}

export function extractListingWithAi(token: string, id: string) {
  return request<DeskListing>(token, `/ai/extract/${id}`, { method: "POST" });
}

export function loadListingInquiry(token: string, id: string, useLlm = false) {
  return request<DueDiligenceInquiry>(token, `/ai/inquiry/${id}`, {
    method: "POST",
    body: JSON.stringify({ useLlm }),
  });
}

export function sendChatMessage(
  token: string,
  body: { messages: ChatMessage[]; listingId?: string | null; listingIds?: string[]; language: Language; conversationId?: string | null },
  signal?: AbortSignal,
) {
  return request<ChatResponse>(token, "/ai/chat", {
    method: "POST",
    signal,
    body: JSON.stringify(body),
  });
}
