/**
 * Listings that between them make `analyze()` write every sentence it has. The snapshot of their English text and the
 * language tests in `messages.test.ts` are both driven by this table.
 */
import { analyze, type Analysis, type AnalysisContext } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";

function listing(partial: Partial<ListingInput> & Pick<ListingInput, "title" | "offer" | "priceEur">): ListingInput {
  return {
    source: "manual",
    sourceUrl: "",
    externalId: null,
    livingAreaM2: null,
    plotAreaM2: null,
    rooms: null,
    city: "",
    district: null,
    postalCode: null,
    state: null,
    street: null,
    latitude: null,
    longitude: null,
    locationPrecision: null,
    propertyType: "apartment",
    yearBuilt: null,
    yearRefurbished: null,
    energyClass: null,
    energyKwh: null,
    energyCert: null,
    heating: null,
    condoFeeEur: null,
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
    ...partial,
  };
}

type Case = { name: string; listing: Parameters<typeof listing>[0]; assumptions?: Partial<Assumptions>; context?: AnalysisContext };

const buy = { title: "Home", offer: "buy" as const, priceEur: 465000 };
const flat = { ...buy, livingAreaM2: 92, rooms: 4, city: "Darmstadt", postalCode: "64283", state: "HE" };
const lease = { key: "leasehold" as const, snippet: "Das Grundstück ist im Erbbaurecht." };
const history = { firstKnownPriceEur: 500000, totalChangeEur: -35000, totalChangePct: -7, reductions: 2, daysOnMarket: 200, startedBasis: "portal" as const };
const published = { status: "published" as const, eurPerM2: 1234.5, zone: "Mitte", stichtag: null, source: "BY" };
const band = (value: string, kind: "apartment" | "house" = "apartment") => ({ name: "Darmstadt", stateName: "Hessen", year: 2024, band: value, kind, group: null });
const plot = { ...buy, propertyType: "land" as const };
const today = { now: "2026-12-27T12:00:00Z", nowYear: 2026 };

export const CASES: Case[] = [
  { name: "old gas flat", listing: { ...flat, yearBuilt: 1912, energyClass: "E", energyKwh: 140, energyCert: "consumption", heating: "Gas", floor: "Souterrain", condoFeeEur: 450, commissionPercent: 3.57, monument: true, tenantOccupied: true, snippet: "Zwangsversteigerung" }, assumptions: { monthlyBudgetEur: 1000 } },
  { name: "new flat", listing: { ...flat, priceEur: 250000, yearBuilt: 2021, energyClass: "A", commissionPercent: 0, heating: "Wärmepumpe", condoFeeEur: 200 }, assumptions: { monthlyBudgetEur: 9000, equityMode: "eur", equityEur: 200000 } },
  { name: "expensive flat without certificate", listing: { ...flat, priceEur: 900000 }, assumptions: { equityMode: "eur", equityEur: 1000 } },
  { name: "district heat and target", listing: { ...flat, energyKwh: 87.6, heating: "Fernwärme" }, assumptions: { targetEurPerM2: 4200.4, fallbackCommissionPercent: 2.38 } },
  { name: "old heating renewal", listing: { ...flat, energyClass: "C" }, context: { heatingReplacedYear: 1990, nowYear: 2026, energySourceFromDescription: true } },
  { name: "oil house", listing: { ...buy, propertyType: "house", livingAreaM2: 140, energyClass: "H", heating: "Ölheizung" } },
  { name: "leasehold with rent", listing: { ...flat, leasehold: true, groundRentEur: 1200.5 } },
  { name: "leasehold quoted", listing: { ...flat, leasehold: true }, context: { leaseholdFromDescription: true, findings: [lease] } },
  { name: "leasehold from description", listing: { ...flat, leasehold: true, groundRentEur: 90, livingAreaM2: null }, context: { leaseholdFromDescription: true } },
  { name: "text findings", listing: flat, context: { findings: [lease, { key: "special_levy", snippet: "Sonderumlage 5.000 EUR." }] } },
  { name: "land under value", listing: { ...plot, plotAreaM2: 512.5, city: "Ort", state: "BY" }, context: { ...today, bodenrichtwert: published } },
  { name: "land against value, approximate", listing: { ...plot, plotAreaM2: 200, locationPrecision: "approximate" }, context: { ...today, bodenrichtwert: { ...published, zone: null } } },
  { name: "land value and living area", listing: flat, context: { bodenrichtwert: published } },
  { name: "land value, no plot area", listing: buy, context: { bodenrichtwert: published } },
  { name: "below band", listing: { ...flat, city: "Ort" }, context: { districtSaleBand: band("5500 bis unter 6000") } },
  { name: "inside band", listing: { ...flat, city: "Ort" }, context: { districtSaleBand: band("5000 bis unter 5500") } },
  { name: "above band, house", listing: { ...flat, propertyType: "house" }, context: { districtSaleBand: band("3000 bis unter 3500", "house") } },
  { name: "open band", listing: { ...flat, city: "Ort" }, context: { districtSaleBand: band("3250 und mehr") } },
  { name: "parking, several spaces", listing: { ...flat, parkingPriceEur: 10000, parkingSpaces: 2 }, context: { history } },
  { name: "parking, assumed", listing: { ...flat, parkingPriceEur: 15000 }, context: { history: { ...history, totalChangeEur: -9000, totalChangePct: -1.94, reductions: 1, daysOnMarket: 3 } } },
  { name: "long online", listing: flat, context: { history: { ...history, reductions: 0, totalChangeEur: 0, totalChangePct: 0 } } },
  { name: "below portal estimate", listing: { ...flat, portalMarketEurPerM2: 6000 } },
  { name: "above portal estimate", listing: { ...flat, portalMarketEurPerM2: 4000 } },
  { name: "deadline passed", listing: { ...plot, applicationDeadline: "2026-01-01", buildingObligation: "Build within 5 years." }, context: today },
  { name: "deadline tomorrow", listing: { ...plot, applicationDeadline: "2026-12-28" }, context: today },
  { name: "deadline in days", listing: { ...plot, applicationDeadline: "2027-01-10" }, context: today },
  { name: "rental", listing: { title: "Rental", offer: "rent", priceEur: 900, livingAreaM2: 60 } },
  { name: "no price", listing: { ...buy, priceEur: null } },
  { name: "flood, high, protected building", listing: flat, context: { flood: "high", heritage: ["building"] } },
  { name: "flood, medium, protected group", listing: flat, context: { flood: "medium", heritage: ["group"] } },
  { name: "flood, low, archaeological site", listing: flat, context: { flood: "low", heritage: ["site"] } },
  { name: "group and site", listing: flat, context: { heritage: ["group", "site"] } },
  { name: "income and savings, purchase", listing: { ...flat, condoFeeEur: 285, energyClass: "C" }, assumptions: { netIncomeEurMonth: 3000, savingsEur: 50000 } },
  { name: "income, rental", listing: { title: "Rental", offer: "rent", priceEur: 900, warmRentEur: 1200, livingAreaM2: 60 }, assumptions: { netIncomeEurMonth: 2500 } },
];

export function run(item: Case): Analysis {
  return analyze(listing(item.listing), { ...DEFAULT_ASSUMPTIONS, ...item.assumptions }, { nowYear: 2026, ...item.context });
}
