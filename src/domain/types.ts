export const STATES = [
  { id: "BW", name: "Baden-Wuerttemberg", tax: 5 },
  { id: "BY", name: "Bavaria", tax: 3.5 },
  { id: "BE", name: "Berlin", tax: 6 },
  { id: "BB", name: "Brandenburg", tax: 6.5 },
  { id: "HB", name: "Bremen", tax: 5.5 },
  { id: "HH", name: "Hamburg", tax: 5.5 },
  { id: "HE", name: "Hesse", tax: 6 },
  { id: "MV", name: "Mecklenburg-Vorpommern", tax: 6 },
  { id: "NI", name: "Lower Saxony", tax: 5 },
  { id: "NW", name: "North Rhine-Westphalia", tax: 6.5 },
  { id: "RP", name: "Rhineland-Palatinate", tax: 5 },
  { id: "SL", name: "Saarland", tax: 6.5 },
  { id: "SN", name: "Saxony", tax: 5.5 },
  { id: "ST", name: "Saxony-Anhalt", tax: 5 },
  { id: "SH", name: "Schleswig-Holstein", tax: 6.5 },
  { id: "TH", name: "Thuringia", tax: 5 },
] as const;

export type StateId = (typeof STATES)[number]["id"];
export type Offer = "buy" | "rent";
export type PropertyType = "apartment" | "house" | "land" | "multi" | "other";
export type Source = "immobilienscout24" | "immowelt" | "baupilot" | "manual";
export type EnergyCert = "consumption" | "demand";
/** `won`: the household bought or rented it. */
export const LISTING_STATUSES = ["open", "visit", "offer", "won", "pass"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export type ListingInput = {
  source: Source;
  sourceUrl: string;
  externalId: string | null;
  title: string;
  offer: Offer;
  priceEur: number | null;
  /** True only when the portal's price/rent field itself said "auf Anfrage". Not stored in a column. */
  priceOnRequest?: boolean;
  livingAreaM2: number | null;
  plotAreaM2: number | null;
  rooms: number | null;
  city: string;
  district: string | null;
  postalCode: string | null;
  state: StateId | null;
  street: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Set by the server. "exact" means both coordinates came from the exposé. */
  locationPrecision: "exact" | "approximate" | null;
  propertyType: PropertyType;
  yearBuilt: number | null;
  yearRefurbished: number | null;
  energyClass: string | null;
  energyKwh: number | null;
  energyCert: EnergyCert | null;
  heating: string | null;
  condoFeeEur: number | null;
  coldRentEur: number | null;
  warmRentEur: number | null;
  depositEur: number | null;
  rentContract: "open" | "fixed" | "stepped" | "indexed" | null;
  commissionPercent: number | null;
  commissionText: string | null;
  condition: string | null;
  floor: string | null;
  features: string[];
  snippet: string;
  leasehold: boolean;
  groundRentEur: number | null;
  monument: boolean;
  tenantOccupied: boolean;
  /** The heating installation ("Zentralheizung"), not the fuel. `heating` stays the combined label. */
  heatingSystem: string | null;
  /** The fuel or source ("Pellets", "Wärmepumpe", "Gas"), canonical when it is a known one. */
  energySource: string | null;
  parkingSpaces: number | null;
  parkingType: ParkingType | null;
  /** Extra purchase price for the parking space, when the exposé states one. */
  parkingPriceEur: number | null;
  bathrooms: number | null;
  bedrooms: number | null;
  availableFrom: string | null;
  /** When the portal says the listing went online, as an ISO timestamp. */
  listedAt: string | null;
  /** The earlier asking price the portal shows, undated. Not an observation. */
  portalPreviousPriceEur: number | null;
  /** The portal's own EUR/m2 estimate and its range. Display only, area not stated. */
  portalMarketEurPerM2: number | null;
  portalMarketLowEurPerM2: number | null;
  portalMarketHighEurPerM2: number | null;
  /** Long text, as published. Only the detail route returns it. */
  description: ListingDescription | null;
  /** Label and value pairs from the exposé, as published. Only the detail route returns them. */
  details: DetailPair[];
  /** Photos and floor plans at their portal CDN addresses; the server keeps copies. Only the detail route returns them. */
  images: ImageRef[];
  /** The last day to apply for a plot, `YYYY-MM-DD`. */
  applicationDeadline: string | null;
  /** The duty to build, as the seller states it. */
  buildingObligation: string | null;
};

/** The only hosts an image may be loaded from. The desk's img-src and the server's downloads use the same two. */
export const IMAGE_HOSTS = ["pictures.immobilienscout24.de", "mms.immowelt.de"] as const;
/** Photos and floor plans are capped apart, so many photos never push the plans out. Mirrored in extension/extract.js. */
export const IMAGE_QUOTA = { photo: 30, floorplan: 10 } as const;
export type ImageRef = { url: string; caption: string | null; kind: "photo" | "floorplan" };

export type ParkingType = "garage" | "underground" | "carport" | "outdoor" | "other";
export type ListingDescription = {
  object: string | null;
  furnishing: string | null;
  location: string | null;
  other: string | null;
};
export type DetailPair = { label: string; value: string };

/**
 * Where a number came from.
 *
 * - `user` means the desk owner typed it. A market refresh never moves it.
 * - `market` means the owner accepted a published market figure. A refresh may move it, and the
 *   desk says when it did.
 * - `builtin` means the shipped default. A refresh only offers a suggestion; it never moves it on
 *   its own, so a score stays put until the owner accepts a new figure.
 */
export type Provenance = {
  source: "user" | "market" | "builtin";
  /** The period the figure belongs to, as published. Null when there is no dated source. */
  asOf: string | null;
  /** Who published it, for the desk to show. */
  note: string | null;
};

export const BUILTIN_PROVENANCE: Provenance = { source: "builtin", asOf: null, note: null };

/**
 * The heating rates the owner can set, one per fuel.
 *
 * The eight fuels the analysis knows collapse into six rates, because what matters is what
 * burns: a heat pump, an electric heater and night storage all burn electricity, and biogas is
 * sold as gas. Oil gets a market suggestion from the European Commission's Weekly Oil Bulletin.
 * District heat and biomass have no published price, so their rates are the owner's to set.
 *
 * The last rate is for a fuel that is not named at all: the price of the heat itself, rather than
 * the price of a carrier, which is what the analysis falls back on.
 */
export const ENERGY_RATES = ["electric", "gas", "district", "oil", "biomass", "unknown"] as const;
export type EnergyRate = (typeof ENERGY_RATES)[number];

/** The heating rate per fuel, in euro per kWh, with where each one came from. */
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

/** The name of the field that holds a fuel's origin. */
export type EnergyRateProvenanceKey = `${EnergyRate}Provenance`;

/**
 * The rates the product ships with.
 *
 * These are rough figures, not prices. The household electricity and gas rates are what a home
 * heated that way used to cost before the published prices were read, and the oil rate predates the
 * published one too; the district heat and biomass rates have no national average behind them.
 */
export const DEFAULT_ENERGY_RATES: EnergyRateAssumptions = {
  electric: 0.32,
  electricProvenance: BUILTIN_PROVENANCE,
  gas: 0.11,
  gasProvenance: BUILTIN_PROVENANCE,
  district: 0.16,
  districtProvenance: BUILTIN_PROVENANCE,
  oil: 0.1,
  oilProvenance: BUILTIN_PROVENANCE,
  biomass: 0.08,
  biomassProvenance: BUILTIN_PROVENANCE,
  unknown: 0.12,
  unknownProvenance: BUILTIN_PROVENANCE,
};

/** The property types a purchase can have a target price of its own for. */
export const TARGET_TYPES = ["apartment", "house", "multi"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

export type Assumptions = {
  equityMode: "percent" | "eur";
  equityPercent: number;
  equityEur: number;
  interestPercent: number;
  /** Where `interestPercent` came from. */
  interestProvenance: Provenance;
  termYears: number;
  /** Years the interest rate is fixed (Zinsbindung). After that the rest of the loan is refinanced at another rate. */
  fixedYears: number;
  /** A voluntary repayment on top of the monthly payment (Sondertilgung), at the end of each loan year. */
  specialRepaymentEurYear: number;
  /** A second loan at its own terms (KfW, building society, family) that takes part of the borrowed amount. Null or 0 is none. */
  secondLoanEur: number | null;
  secondLoanInterestPercent: number;
  secondLoanTermYears: number;
  /** What the desk calls the second loan, at most 40 characters. */
  secondLoanLabel: string | null;
  notaryPercent: number;
  /** Where `notaryPercent` came from. */
  notaryProvenance: Provenance;
  registerPercent: number;
  /** Where `registerPercent` came from. */
  registerProvenance: Provenance;
  fallbackCommissionPercent: number;
  /** Where `fallbackCommissionPercent` came from. */
  commissionProvenance: Provenance;
  /** The heating rate per fuel, and where each one came from. */
  energyRates: EnergyRateAssumptions;
  /** Upkeep of a house you own, per m2 of living area and year, before the age factor. A flat's Hausgeld already covers it. */
  maintenanceEurPerM2Year: number;
  /** Grundsteuer for a house you own, per year. */
  propertyTaxEurYear: number;
  /** Grundsteuer for an apartment you own, per year. The Hausgeld never contains it. */
  apartmentPropertyTaxEurYear: number;
  /** Building insurance for a house you own, per m2 of living area and year. */
  insuranceEurPerM2Year: number;
  /** How long you would own the home when buying is compared with renting. */
  horizonYears: number;
  /** What money kept out of the home would earn per year. Also the opportunity cost of the equity. */
  equityReturnPercent: number;
  /** How much the home's price is assumed to change per year. */
  appreciationPercent: number;
  /** How much the rent is assumed to rise per year. */
  rentGrowthPercent: number;
  monthlyBudgetEur: number | null;
  /** The household's net income per month. The owner's own figure: null until entered. */
  netIncomeEurMonth: number | null;
  /** What the household has saved, of which the equity is a part. Null until entered. */
  savingsEur: number | null;
  targetEurPerM2: number | null;
  /** The owner's target for one property type. Null uses `targetEurPerM2`. */
  targetEurPerM2ByType: Record<TargetType, number | null>;
  defaultState: StateId | null;
  /** Construction price index for residential buildings, 2010 = 100. Only the value estimate reads it. */
  constructionCostIndex: number | null;
  /** Where `constructionCostIndex` came from. */
  constructionCostIndexProvenance: Provenance;
  /** The owner's price of building a house, per m2 of living area. Never shipped: null until entered. */
  buildEurPerM2: number | null;
  /** The owner's ancillary building costs, as a percentage of the building cost. Null is unknown, not none. */
  buildExtraPercent: number | null;
};

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  equityMode: "percent",
  equityPercent: 20,
  equityEur: 100000,
  interestPercent: 3.6,
  interestProvenance: BUILTIN_PROVENANCE,
  termYears: 30,
  fixedYears: 10,
  specialRepaymentEurYear: 0,
  secondLoanEur: null,
  secondLoanInterestPercent: 2,
  secondLoanTermYears: 20,
  secondLoanLabel: null,
  notaryPercent: 1.5,
  notaryProvenance: BUILTIN_PROVENANCE,
  registerPercent: 0.5,
  registerProvenance: BUILTIN_PROVENANCE,
  fallbackCommissionPercent: 3.57,
  commissionProvenance: BUILTIN_PROVENANCE,
  energyRates: DEFAULT_ENERGY_RATES,
  maintenanceEurPerM2Year: 10,
  propertyTaxEurYear: 450,
  apartmentPropertyTaxEurYear: 250,
  insuranceEurPerM2Year: 2.5,
  horizonYears: 10,
  equityReturnPercent: 3,
  appreciationPercent: 1.5,
  rentGrowthPercent: 2,
  monthlyBudgetEur: null,
  netIncomeEurMonth: null,
  savingsEur: null,
  targetEurPerM2: null,
  targetEurPerM2ByType: { apartment: null, house: null, multi: null },
  defaultState: null,
  constructionCostIndex: null,
  constructionCostIndexProvenance: BUILTIN_PROVENANCE,
  buildEurPerM2: null,
  buildExtraPercent: null,
};

export type Flag = {
  severity: "bad" | "warn" | "info" | "good";
  /** The sentence in `messages.ts`; `title` and `detail` are its English text filled with `params`. */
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
  /** The sentence `note` was written from, in `messages.ts`, and its values. */
  noteCode: string | null;
  noteParams: Record<string, string | number>;
  applicable: boolean;
};
