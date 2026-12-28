import { berlinDate } from "./events.js";
import { annuityMonthly, lookupBenchmark, remainingBalance, resolveState, roundEuro, stateById, yearsToRepay } from "./reference.js";
import type { Bodenrichtwert } from "./bodenrichtwert.js";
import type { DescriptionFinding } from "./describe.js";
import type { DistrictSaleBand } from "./district-band.js";
import type { FloodLikelihood } from "./flood.js";
import type { HeritageKind } from "./heritage.js";
import type { PriceHistory } from "./history.js";
import { flagText, subscoreText, type FlagCode, type FormatNumber, type MessageParams, type NoteCode } from "./messages.js";
import { TARGET_TYPES, type Assumptions, type EnergyRate, type Flag, type ListingInput, type Subscore } from "./types.js";

/** The score from which the verdict reads "worth a look". `maxOffer` solves for the price at this score. */
export const WORTH_A_LOOK = 65;

/**
 * The monthly figure the budget is checked against: the owner's share of a multi-family house with rents, else the
 * whole cost. `maxOffer` reads the same one.
 */
export function budgetMonthly(analysis: Pick<Analysis, "monthlyOwnShareEur" | "monthlyTotal">): number | null {
  return analysis.monthlyOwnShareEur ?? analysis.monthlyTotal;
}

/** The second loan's part of the borrowed amount. The main loan is `loanEur` less this one. */
export type SecondLoan = {
  loanEur: number;
  monthlyEur: number;
  interestPercent: number;
  termYears: number;
  /** Owed when the main loan's fixed-rate period ends. */
  remainingDebtEur: number;
};

export type Analysis = {
  offer: ListingInput["offer"];
  stateId: string | null;
  stateName: string | null;
  stateSource: "listing" | "postal" | "default" | null;
  pricePerLivingM2: number | null;
  pricePerPlotM2: number | null;
  pricePerRoom: number | null;
  rentPerM2: number | null;
  transferTaxPercent: number | null;
  transferTaxEur: number | null;
  notaryEur: number | null;
  registerEur: number | null;
  commissionPercent: number | null;
  commissionAssumed: boolean;
  commissionEur: number | null;
  /** Parking bought with the home: unit price times the spaces. It is part of what taxes and fees are charged on. */
  parkingEur: number | null;
  parkingUnitEur: number | null;
  parkingSpaces: number | null;
  parkingSpacesAssumed: boolean;
  extraEur: number | null;
  /** The owner's renovation budget, in cash or loan. No tax or fee is charged on it. Null without one. */
  worksEur: number | null;
  cashToCloseEur: number | null;
  equityEur: number | null;
  loanEur: number | null;
  equityCoversCosts: boolean | null;
  monthlyDebt: number | null;
  initialRepaymentPercent: number | null;
  /** The fixed-rate period the figures below refer to. Null without a loan. */
  fixedYears: number | null;
  /** Still owed when the fixed-rate period ends. Zero when it covers the whole term. */
  remainingDebtEur: number | null;
  /** The payment on that debt over the rest of the term if the rate is then one or two points higher. Null when nothing is left. */
  refinanceMonthlyPlus1Eur: number | null;
  refinanceMonthlyPlus2Eur: number | null;
  /** The planned yearly special repayment the debt figures include. Zero without a loan. It is in no monthly figure. */
  specialRepaymentEurYear: number;
  /** Years until the loan is repaid at an unchanged rate, special repayment included. With a second loan it is the later payoff of the two, so it may exceed the main loan's term. Null without a loan. */
  debtFreeAfterYears: number | null;
  /** Null without a second loan. */
  secondLoan: SecondLoan | null;
  monthlyHeating: number | null;
  annualHeating: number | null;
  /** The owner says the Hausgeld holds the heating, so the estimate above is in no monthly sum. */
  heatingCountedInCondoFee: boolean;
  heatingKwh: number | null;
  heatingEuroPerKwh: number | null;
  monthlyCondoFee: number | null;
  monthlyGroundRent: number | null;
  /** House or multi-family house you buy, from living area and building age. Null for anything else, when the area is unknown, and when the exposé states a Hausgeld, which already covers it. */
  monthlyMaintenance: number | null;
  /** Grundsteuer. Set for every bought apartment, house or multi-family house, also with a stated Hausgeld, which never contains it. */
  monthlyPropertyTax: number | null;
  /** Same rule as maintenance: null without a living area and when a stated Hausgeld covers it. */
  monthlyInsurance: number | null;
  /** What owning costs each month apart from the loan and the heating, which a renter pays too. Null when any part is unknown. */
  monthlyRunning: number | null;
  monthlyTotal: number | null;
  monthlyPartial: number | null;
  grossYield: number | null;
  /** The building's monthly cold rent, for a bought multi-family house only. */
  monthlyRentEur: number | null;
  /** That rent minus the loan and every monthly cost except heating. Positive means the rents cover them. */
  monthlyAfterRentEur: number | null;
  /** What the owner of a multi-family house adds each month after the rents, 0 when they cover it all. It is what the budget is checked against. */
  monthlyOwnShareEur: number | null;
  /** The year's rent less the running costs, as a percentage of the cash to close. Display only. */
  netYield: number | null;
  /** The monthly cost (a rental's warm rent) as a percentage of the net household income. Null when either is unknown. */
  incomeSharePercent: number | null;
  /** The savings less the cash a purchase takes besides the loan. Below 0 the equity is more than the savings. */
  reserveAfterPurchaseEur: number | null;
  benchmark: { label: string; eurPerM2: number } | null;
  benchmarkDeltaPct: number | null;
  subscores: Subscore[];
  score: number | null;
  /** The monthly cost is over the budget, and the score would otherwise have read "worth a look" or better. */
  scoreCappedByBudget: boolean;
  verdict: string;
  flags: Flag[];
};

const CLASS_KWH: Record<string, number> = {
  "A+": 20, A: 40, B: 62, C: 88, D: 115, E: 145, F: 180, G: 225, H: 280,
};
const CLASS_SCORE: Record<string, number> = {
  "A+": 100, A: 90, B: 78, C: 64, D: 50, E: 36, F: 22, G: 12, H: 6,
};

/** Price subscore by the ratio of the price per m2 to its reference. It never rises with the price. */
const PRICE_CURVE: [number, number][] = [[0.75, 100], [1, 68], [1.25, 40], [1.6, 8]];

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(ratio: number, points: [number, number][]): number {
  if (ratio <= points[0][0]) return points[0][1];
  for (let index = 1; index < points.length; index += 1) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    if (ratio <= x1) return y0 + ((ratio - x0) / (x1 - x0)) * (y1 - y0);
  }
  return points[points.length - 1][1];
}

type Fuel = "heatpump" | "electric" | "storage" | "district" | "oil" | "biomass" | "biogas" | "gas";

/**
 * Which heating rate each fuel uses.
 *
 * The eight fuels collapse into five rates, because what matters is what burns: a heat pump, an
 * electric heater and night storage all burn electricity, and biogas is sold as gas. A fuel that
 * is not named uses the `unknown` rate.
 */
const FUEL_RATE_KEY: Record<Fuel, EnergyRate> = {
  heatpump: "electric",
  electric: "electric",
  storage: "electric",
  district: "district",
  oil: "oil",
  biomass: "biomass",
  biogas: "gas",
  gas: "gas",
};

/**
 * What the home is heated with, decided once and used for the rate, the energy adjustment and the flags, so they cannot
 * disagree. The fuel the exposé names wins; the combined heating label only stands in when none is named. A fuel that
 * is named but not recognised is unknown, not read from the label. Renewable and district heat are checked before
 * gas, so "Fernwärme aus Gas" is district heat and "Biogas" is not fossil.
 */
export function fuelOf(listing: ListingInput): Fuel | null {
  const text = (listing.energySource ?? listing.heating ?? "").toLowerCase();
  if (!text.trim()) return null;
  if (/w(ä|ae|a)rmepumpe|heat.?pump|erdw|geotherm/.test(text)) return "heatpump";
  if (/nacht|night|storage heater/.test(text)) return "storage";
  if (/strom|electric|elektro|infrarot|direktheiz/.test(text)) return "electric";
  if (/fern|district/.test(text)) return "district";
  // "Ölheizung" and "Öl-Zentralheizung" are compounds, so Öl only has to start a word. "boiler" is not oil.
  if (/(^|[^a-zäöü])(öl|oel)|(^|[^a-z])oil([^a-z]|$)|heiz(ö|oe)l/.test(text)) return "oil";
  if (/pellet|holz|wood|hackschnitzel/.test(text)) return "biomass";
  if (/bio-?gas/.test(text)) return "biogas";
  if (text.includes("gas")) return "gas";
  return null;
}

/** Older buildings need more upkeep. The newer of the build and refurbishment years counts. Unknown age is the middle band. */
function upkeepAgeFactor(listing: ListingInput, nowYear: number): number {
  const year = Math.max(listing.yearBuilt ?? 0, listing.yearRefurbished ?? 0);
  if (year <= 0) return 1;
  const age = nowYear - year;
  if (age < 10) return 0.5;
  if (age < 30) return 1;
  if (age < 60) return 1.4;
  return 1.8;
}

/** How the English sentences write a number. Grouped figures keep the German separators they have always had. */
const englishNumber: FormatNumber = (value, style) => {
  if (style === "figure") return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(value);
  return style === "fixed2" ? value.toFixed(2) : String(value);
};

/** A flag from its code and values, with the English text filled in. */
function flagOf(severity: Flag["severity"], code: FlagCode, params: MessageParams = {}): Flag {
  return { severity, ...flagText({ code, params, title: "", detail: "" }, "en", englishNumber), code, params };
}

type Note = { code: NoteCode; params: MessageParams };

const note = (code: NoteCode, params: MessageParams = {}): Note => ({ code, params });

function subscoreOf(key: string, score: number, weight: number, { code, params }: Note, applicable: boolean): Subscore {
  const text = subscoreText({ key, label: "", note: "", noteCode: code, noteParams: params }, "en", englishNumber);
  return { key, label: text.label, score, weight, note: text.note, noteCode: code, noteParams: params, applicable };
}

/** A larger share of the income for housing than this is flagged. The desk suggests a budget at 35 percent. */
const HIGH_INCOME_SHARE_PCT = 40;

/** A price down this far is worth a flag, and down the larger figure a stronger one. */
const CUT_PCT = 1;
const LARGE_CUT_PCT = 5;
const LONG_ONLINE_DAYS = 120;

type History = NonNullable<AnalysisContext["history"]>;

/** Shared by the flags and the price bonus, so the two cannot disagree. */
function priceCutBy(history: History, pct: number): history is History & { firstKnownPriceEur: number; totalChangePct: number } {
  return history.reductions > 0 && history.totalChangePct != null && history.totalChangePct <= -pct && history.firstKnownPriceEur != null;
}

/** Only the portal's listing date counts: the day this desk first saw a listing says nothing about how long it was online. */
function longOnline(history: History): boolean {
  return history.startedBasis === "portal" && history.daysOnMarket >= LONG_ONLINE_DAYS;
}

/** One bonus on the price subscore, the largest that applies, never a stack. A cut is named before the time online. */
function negotiationBonus(history: History): { points: number; params: MessageParams } | null {
  const large = priceCutBy(history, LARGE_CUT_PCT);
  if (large || priceCutBy(history, CUT_PCT)) {
    const percent = Math.round(Math.abs(history.totalChangePct ?? 0) * 10) / 10;
    return { points: large ? 5 : 3, params: { bonus: "cut", bonusPercent: percent } };
  }
  if (longOnline(history)) return { points: 3, params: { bonus: "online", bonusDays: history.daysOnMarket } };
  return null;
}

/** Reads a sale band such as "2500 bis unter 3000". An open end is null; unreadable text gives null. */
export function bandRange(band: string): { floor: number | null; ceiling: number | null } | null {
  const text = band.trim();
  const bounded = text.match(/^(\d+)\s+bis unter\s+(\d+)$/);
  if (bounded) {
    const floor = Number(bounded[1]);
    const ceiling = Number(bounded[2]);
    if (floor > 0 && ceiling > floor) return { floor, ceiling };
    return null;
  }
  const open = text.match(/^(\d+)\s+und mehr$/);
  if (open) {
    const floor = Number(open[1]);
    return floor > 0 ? { floor, ceiling: null } : null;
  }
  const under = text.match(/^bis unter\s+(\d+)$/);
  if (under) {
    const ceiling = Number(under[1]);
    return ceiling > 0 ? { floor: null, ceiling } : null;
  }
  return null;
}

function landValueFlag(
  buy: boolean,
  listing: ListingInput,
  price: number | null,
  pricePerLivingM2: number | null,
  land: Bodenrichtwert | null | undefined,
): Flag | null {
  if (!buy || price == null || price <= 0 || !land || land.status !== "published" || !(land.eurPerM2 > 0)) return null;
  const eur = land.eurPerM2;
  const params: MessageParams = { eur, price: roundEuro(price) };
  if (land.zone) params.zone = land.zone;
  const approximate = listing.locationPrecision === "approximate";
  if (approximate) params.approximate = 1;
  const plot = listing.plotAreaM2;
  if (plot != null && plot > 0) {
    const total = eur * plot;
    Object.assign(params, { total: roundEuro(total), plot });
    if (pricePerLivingM2 != null) params.perLiving = pricePerLivingM2;
    if (price < total && !approximate) return flagOf("good", "land_under_value", params);
    return flagOf("info", "land_against_value", params);
  }
  if (pricePerLivingM2 == null) return flagOf("info", "land_no_plot_area", params);
  return flagOf("info", "land_other_unit", { ...params, perLiving: pricePerLivingM2 });
}

function districtBandFlag(
  buy: boolean,
  listing: ListingInput,
  pricePerLivingM2: number | null,
  band: DistrictSaleBand | null | undefined,
): Flag | null {
  if (!buy || !band || pricePerLivingM2 == null || !(pricePerLivingM2 > 0)) return null;
  // matchDistrictBand already ties kind to propertyType. Refuse a hand-built mismatch anyway.
  if (band.kind !== listing.propertyType) return null;
  const range = bandRange(band.band);
  if (!range) return null;
  const params: MessageParams = { price: pricePerLivingM2, kind: band.kind, name: band.name, year: band.year, band: band.band };
  if (range.floor != null && pricePerLivingM2 < range.floor) return flagOf("good", "below_district_band", params);
  if (range.ceiling != null && pricePerLivingM2 >= range.ceiling) return flagOf("warn", "above_district_band", params);
  return flagOf("info", "inside_district_band", params);
}

const DEADLINE_WARN_DAYS = 21;

/** A plot's application deadline and duty to build. They change no score. */
function plotFlags(listing: ListingInput, now: string | undefined): Flag[] {
  const found: Flag[] = [];
  const deadline = listing.applicationDeadline;
  if (deadline) {
    const today = berlinDate(now ? new Date(now) : new Date());
    const days = Math.round((Date.parse(deadline) - Date.parse(today)) / 86_400_000);
    if (days < 0) found.push(flagOf("info", "deadline_passed", { date: deadline }));
    else if (days <= DEADLINE_WARN_DAYS) found.push(flagOf("warn", "deadline_soon", { days, date: deadline }));
  }
  if (listing.buildingObligation) found.push(flagOf("info", "duty_to_build", { text: listing.buildingObligation }));
  return found;
}

export type AnalysisContext = {
  /** The owner's renovation budget for a purchase. */
  worksEur?: number | null;
  /** The owner says the Hausgeld already holds the heating. It counts only for a purchase with a Hausgeld. */
  heatingInCondoFee?: boolean | null;
  /** `coldRentEur` is the sum of the units' rents, so 0 is a known rent (every unit vacant), not a missing one. */
  coldRentFromUnits?: boolean;
  bodenrichtwert?: Bodenrichtwert | null;
  districtSaleBand?: DistrictSaleBand | null;
  /** Facts read from the description. A few become flags; none is a score input. */
  findings?: DescriptionFinding[];
  /** From the description, so it is a hint and never a stored column. Feeds the energy subscore. */
  heatingReplacedYear?: number | null;
  /** `energySource` was filled from the description, so the energy note says so. */
  energySourceFromDescription?: boolean;
  /** `leasehold` was filled from the description, so its flag quotes the sentence. */
  leaseholdFromDescription?: boolean;
  history?: Pick<PriceHistory, "firstKnownPriceEur" | "totalChangeEur" | "totalChangePct" | "reductions" | "daysOnMarket" | "startedBasis"> | null;
  /** The likelihood of a mapped river flood zone at the point. Null without a cached answer. */
  flood?: FloodLikelihood | null;
  /** The kinds of protection Bavaria's heritage map names at the point. Empty when none is known. */
  heritage?: HeritageKind[];
  /** For tests. Defaults to the current year. */
  nowYear?: number;
  /** The moment of the analysis as an ISO instant, for days counted in Europe/Berlin. Defaults to now. */
  now?: string;
};

export function analyze(listing: ListingInput, assumptions: Assumptions, market: AnalysisContext = {}): Analysis {
  const state = resolveState(listing, assumptions);
  const stateInfo = stateById(state.id);
  const buy = listing.offer === "buy";
  const price = listing.priceEur;
  const living = listing.livingAreaM2;
  const plot = listing.plotAreaM2;
  const benchmark = listing.propertyType === "apartment" ? lookupBenchmark(listing.city) : null;
  const pricePerLivingM2 = buy && price != null && living != null && living > 0 ? price / living : null;
  const pricePerPlotM2 = buy && price != null && plot != null && plot > 0 ? price / plot : null;
  const pricePerRoom = buy && price != null && listing.rooms != null && listing.rooms > 0 ? price / listing.rooms : null;
  const rentBasis = listing.coldRentEur ?? (listing.offer === "rent" ? price : null);
  const rentPerM2 = rentBasis != null && living != null && living > 0 ? rentBasis / living : null;
  // A plot and type `other` have no target of their own.
  const targetType = TARGET_TYPES.find((type) => type === listing.propertyType);
  const typeTarget = targetType ? assumptions.targetEurPerM2ByType[targetType] : null;
  const generalTarget = assumptions.targetEurPerM2 != null && assumptions.targetEurPerM2 > 0 ? assumptions.targetEurPerM2 : null;
  const target = typeTarget ?? generalTarget;
  const reference = target ?? benchmark?.eurPerM2 ?? null;
  const benchmarkDeltaPct = pricePerLivingM2 != null && benchmark ? ((pricePerLivingM2 - benchmark.eurPerM2) / benchmark.eurPerM2) * 100 : null;

  let transferTaxPercent: number | null = null;
  let transferTaxEur: number | null = null;
  let notaryEur: number | null = null;
  let registerEur: number | null = null;
  let commissionPercent: number | null = null;
  let commissionAssumed = false;
  let commissionEur: number | null = null;
  let parkingEur: number | null = null;
  let parkingUnitEur: number | null = null;
  let parkingSpaces: number | null = null;
  let parkingSpacesAssumed = false;
  let extraEur: number | null = null;
  let cashToCloseEur: number | null = null;
  const worksEur = buy && market.worksEur != null && roundEuro(market.worksEur) > 0 ? roundEuro(market.worksEur) : null;
  let equityEur: number | null = null;
  let loanEur: number | null = null;
  let equityCoversCosts: boolean | null = null;
  let monthlyDebt: number | null = null;
  let initialRepaymentPercent: number | null = null;
  let fixedYears: number | null = null;
  let remainingDebtEur: number | null = null;
  let refinanceMonthlyPlus1Eur: number | null = null;
  let refinanceMonthlyPlus2Eur: number | null = null;
  let specialRepaymentEurYear = 0;
  let debtFreeAfterYears: number | null = null;
  let secondLoan: SecondLoan | null = null;

  // Set without an asking price too: the desk tries other prices, and only the analysis holds a space the description named.
  if (buy && listing.parkingPriceEur != null && listing.parkingPriceEur > 0) {
    parkingUnitEur = roundEuro(listing.parkingPriceEur);
    parkingSpaces = listing.parkingSpaces ?? 1;
    parkingSpacesAssumed = listing.parkingSpaces == null;
  }

  if (buy && price != null && price > 0) {
    // A parking space sold with the home is part of the same purchase, so taxes and fees are charged on it too.
    // Without a stated price nothing is added, and it is never counted as zero.
    if (parkingUnitEur != null && parkingSpaces != null) parkingEur = roundEuro(parkingUnitEur * parkingSpaces);
    const purchaseBase = roundEuro(price) + (parkingEur ?? 0);
    if (stateInfo) {
      transferTaxPercent = stateInfo.tax;
      transferTaxEur = roundEuro((purchaseBase * stateInfo.tax) / 100);
    }
    notaryEur = roundEuro((purchaseBase * assumptions.notaryPercent) / 100);
    registerEur = roundEuro((purchaseBase * assumptions.registerPercent) / 100);
    if (listing.commissionPercent != null) commissionPercent = listing.commissionPercent;
    else {
      commissionPercent = assumptions.fallbackCommissionPercent;
      commissionAssumed = true;
    }
    commissionEur = roundEuro((purchaseBase * (commissionPercent ?? 0)) / 100);
    const tax = transferTaxEur ?? 0;
    extraEur = tax + notaryEur + registerEur + commissionEur;
    if (transferTaxEur == null) extraEur = null;
    cashToCloseEur = extraEur == null ? null : purchaseBase + extraEur + (worksEur ?? 0);
    const equityRaw = assumptions.equityMode === "percent" ? (purchaseBase * assumptions.equityPercent) / 100 : assumptions.equityEur;
    equityEur = roundEuro(Math.max(0, equityRaw));
    if (cashToCloseEur != null) {
      loanEur = Math.max(0, cashToCloseEur - equityEur);
      equityCoversCosts = extraEur != null ? equityEur + 1 >= extraEur : null;
      // The second loan takes its amount out of what is borrowed, never more than that. The main loan is the rest.
      const secondEur = Math.min(roundEuro(assumptions.secondLoanEur ?? 0), loanEur);
      const mainEur = loanEur - secondEur;
      const mainMonthly = roundEuro(annuityMonthly(mainEur, assumptions.interestPercent, assumptions.termYears));
      const secondMonthly = roundEuro(annuityMonthly(secondEur, assumptions.secondLoanInterestPercent, assumptions.secondLoanTermYears));
      monthlyDebt = mainMonthly + secondMonthly;
      if (mainEur > 0) {
        const yearly = mainMonthly * 12;
        const interest = mainEur * (assumptions.interestPercent / 100);
        initialRepaymentPercent = ((yearly - interest) / mainEur) * 100;
      } else initialRepaymentPercent = 0;
      if (loanEur > 0) {
        // A period longer than the term is the whole term. The balance follows the rounded payment shown as the loan.
        fixedYears = Math.min(assumptions.fixedYears, assumptions.termYears);
        // The special repayment goes to the main loan only.
        specialRepaymentEurYear = mainEur > 0 ? assumptions.specialRepaymentEurYear : 0;
        debtFreeAfterYears = yearsToRepay(mainEur, assumptions.interestPercent, assumptions.termYears, mainMonthly, specialRepaymentEurYear);
        const owed = remainingBalance(mainEur, assumptions.interestPercent, assumptions.termYears, fixedYears, mainMonthly, specialRepaymentEurYear);
        let secondOwed = 0;
        if (secondEur > 0) {
          const { secondLoanInterestPercent: rate, secondLoanTermYears: term } = assumptions;
          secondOwed = remainingBalance(secondEur, rate, term, fixedYears, secondMonthly);
          debtFreeAfterYears = Math.max(debtFreeAfterYears, yearsToRepay(secondEur, rate, term, secondMonthly));
          secondLoan = { loanEur: secondEur, monthlyEur: secondMonthly, interestPercent: rate, termYears: term, remainingDebtEur: roundEuro(secondOwed) };
        }
        remainingDebtEur = roundEuro(owed) + roundEuro(secondOwed);
        const yearsLeft = assumptions.termYears - fixedYears;
        const refinanced = owed > 0 && yearsLeft > 0;
        if (refinanced || secondOwed > 0) {
          // Only the main loan is refinanced. The second keeps its payment while it still runs.
          const after = (points: number) =>
            (refinanced ? roundEuro(annuityMonthly(owed, assumptions.interestPercent + points, yearsLeft)) : 0) + (secondOwed > 0 ? secondMonthly : 0);
          refinanceMonthlyPlus1Eur = after(1);
          refinanceMonthlyPlus2Eur = after(2);
        }
      }
    }
  }

  const kwh = listing.energyKwh != null && listing.energyKwh > 0 ? listing.energyKwh : listing.energyClass ? (CLASS_KWH[listing.energyClass] ?? null) : null;
  const fuel = fuelOf(listing);
  const euroKwh = assumptions.energyRates[fuel ? FUEL_RATE_KEY[fuel] : "unknown"];
  const annualHeating = kwh != null && living != null && living > 0 && listing.propertyType !== "land" ? roundEuro(kwh * living * euroKwh) : null;
  const monthlyHeating = annualHeating != null ? roundEuro(annualHeating / 12) : null;
  const monthlyCondoFee = listing.condoFeeEur != null ? roundEuro(listing.condoFeeEur) : listing.propertyType === "house" || listing.propertyType === "multi" ? 0 : null;
  const monthlyGroundRent = listing.leasehold ? roundEuro(listing.groundRentEur ?? 0) : 0;
  // A flat's Hausgeld covers upkeep and insurance. A house you own has none, so these stand in for it.
  // A house in a WEG (a terraced house, say) does state a Hausgeld. That already holds the reserve and the building
  // insurance, so only the Grundsteuer, which the Hausgeld never contains, is added. A flat owes it too, at its own figure.
  // Without a living area they are unknown, so the total stays partial. They are never counted as 0.
  const ownsBuilding = buy && (listing.propertyType === "house" || listing.propertyType === "multi");
  const ownsUpkeep = ownsBuilding && listing.condoFeeEur == null;
  const upkeepFactor = upkeepAgeFactor(listing, market.nowYear ?? new Date().getFullYear());
  const hasLiving = living != null && living > 0;
  const monthlyMaintenance = ownsUpkeep && hasLiving ? roundEuro((assumptions.maintenanceEurPerM2Year * upkeepFactor * living) / 12) : null;
  const monthlyInsurance = ownsUpkeep && hasLiving ? roundEuro((assumptions.insuranceEurPerM2Year * living) / 12) : null;
  const ownsFlat = buy && listing.propertyType === "apartment";
  const paysPropertyTax = ownsBuilding || ownsFlat;
  const propertyTaxEurYear = ownsFlat ? assumptions.apartmentPropertyTaxEurYear : assumptions.propertyTaxEurYear;
  const monthlyPropertyTax = paysPropertyTax ? roundEuro(propertyTaxEurYear / 12) : null;
  const heatingCountedInCondoFee = buy && market.heatingInCondoFee === true && listing.condoFeeEur != null;
  const monthlyParts = [
    monthlyDebt,
    ...(heatingCountedInCondoFee ? [] : [monthlyHeating]),
    monthlyCondoFee,
    listing.leasehold ? monthlyGroundRent : 0,
    ...(ownsUpkeep ? [monthlyMaintenance, monthlyInsurance] : []),
    ...(paysPropertyTax ? [monthlyPropertyTax] : []),
  ];
  // A leasehold with no stated ground rent is counted as 0 in the monthly total, but here that would hide a cost.
  const runningGroundRent = listing.leasehold ? (listing.groundRentEur != null ? monthlyGroundRent : null) : 0;
  const runningParts = [monthlyCondoFee, runningGroundRent, ...(ownsUpkeep ? [monthlyMaintenance, monthlyInsurance] : []), ...(paysPropertyTax ? [monthlyPropertyTax] : [])];
  const monthlyRunning = buy && runningParts.every((part) => part != null) ? (runningParts as number[]).reduce((sum, part) => sum + part, 0) : null;
  const knownMonthly = monthlyParts.filter((part): part is number => part != null);
  // Without a lease the ground rent is a 0 that says nothing about the home, so zeros alone are not a known amount.
  const monthlyPartial = knownMonthly.some((part) => part > 0) ? knownMonthly.reduce((sum, part) => sum + part, 0) : null;
  const monthlyComplete = buy && monthlyParts.every((part) => part != null);
  const monthlyTotal = monthlyComplete ? (monthlyParts as number[]).reduce((sum, part) => sum + part, 0) : null;
  // A stored rent of 0 says nothing. The units' 0 says the building is empty.
  const coldRent = listing.coldRentEur != null && (listing.coldRentEur > 0 || (market.coldRentFromUnits === true && listing.coldRentEur === 0)) ? listing.coldRentEur : null;
  const grossYield = buy && price != null && price > 0 && coldRent != null ? ((coldRent * 12) / price) * 100 : null;

  const monthlyRentEur = buy && listing.propertyType === "multi" && coldRent != null ? roundEuro(coldRent) : null;
  // Heating is left out because tenants pay it. `monthlyRunning` is every other part besides the loan.
  const monthlyAfterRentEur = monthlyRentEur != null && monthlyDebt != null && monthlyRunning != null ? monthlyRentEur - monthlyDebt - monthlyRunning : null;
  const monthlyOwnShareEur = monthlyAfterRentEur != null ? Math.max(0, -monthlyAfterRentEur) : null;
  const netYield =
    monthlyRentEur != null && monthlyRunning != null && cashToCloseEur != null && cashToCloseEur !== 0
      ? (((monthlyRentEur - monthlyRunning) * 12) / cashToCloseEur) * 100
      : null;
  const budgetedMonthly = budgetMonthly({ monthlyOwnShareEur, monthlyTotal });

  const income = assumptions.netIncomeEurMonth;
  const housingEur = buy ? monthlyTotal : listing.warmRentEur != null && listing.warmRentEur > 0 ? listing.warmRentEur : null;
  const incomeSharePercent = housingEur != null && income != null && income > 0 ? (housingEur / income) * 100 : null;
  const savings = assumptions.savingsEur;
  const reserveAfterPurchaseEur =
    savings != null && savings > 0 && cashToCloseEur != null && loanEur != null ? roundEuro(savings - (cashToCloseEur - loanEur)) : null;

  const flags: Flag[] = [];
  const findings = market.findings ?? [];
  if (!buy) flags.push(flagOf("info", "rental_listing"));
  if (listing.leasehold) {
    const params: MessageParams = {};
    if (listing.groundRentEur) params.groundRent = listing.groundRentEur;
    if (market.leaseholdFromDescription) {
      const quoted = findings.find((finding) => finding.key === "leasehold");
      if (quoted) params.quote = quoted.snippet;
      else params.fromDescription = 1;
    }
    flags.push(flagOf("bad", "leasehold", params));
  }
  if (market.flood) flags.push(flagOf(buy ? "warn" : "info", "flood_zone", { likelihood: market.flood }));
  // One heritage flag at most. The map's protected building replaces the listing's own word; an ensemble or a site
  // alone gives way to it, and is not flagged for a rental.
  const heritage = buy ? (market.heritage ?? []) : [];
  if (heritage.includes("building")) flags.push(flagOf("warn", "heritage_protected", { building: 1 }));
  else if (listing.monument) flags.push(flagOf("warn", "listed_building"));
  else if (heritage.length) {
    const params: MessageParams = {};
    if (heritage.includes("group")) params.group = 1;
    if (heritage.includes("site")) params.site = 1;
    flags.push(flagOf("info", "heritage_protected", params));
  }
  if (listing.propertyType !== "land" && buy && !listing.energyClass && listing.energyKwh == null) flags.push(flagOf("bad", "energy_certificate_missing"));
  if (listing.energyCert === "consumption") flags.push(flagOf("info", "consumption_certificate"));
  const oilOrStorage = fuel === "oil" || fuel === "storage";
  const gas = fuel === "gas";
  // Both heating flags are about what a buyer will have to replace, so neither is shown on a rental.
  if (buy && oilOrStorage) flags.push(flagOf("warn", "oil_heating"));
  if (buy && gas) flags.push(flagOf("warn", "gas_heating"));
  if (listing.yearBuilt != null && listing.yearBuilt < 1978 && (listing.yearRefurbished == null || listing.yearRefurbished < 2010) && listing.energyClass && ["E", "F", "G", "H"].includes(listing.energyClass)) {
    flags.push(flagOf("warn", "unrenovated", { year: listing.yearBuilt, energyClass: listing.energyClass }));
  }
  if (listing.floor && /souterrain|keller|untergeschoss|basement|\bug\b/i.test(listing.floor)) flags.push(flagOf("warn", "below_ground"));
  if (listing.condoFeeEur != null && living != null && living > 0 && listing.condoFeeEur / living > 4.2) {
    flags.push(flagOf("warn", "high_condo_fee", { perM2: listing.condoFeeEur / living }));
  }
  if (buy && equityCoversCosts === false) flags.push(flagOf("bad", "equity_short"));
  if (buy && listing.propertyType === "apartment" && listing.condoFeeEur == null) flags.push(flagOf("info", "condo_fee_missing"));
  if (listing.commissionPercent === 0) flags.push(flagOf("good", "no_commission"));
  else if (commissionAssumed && buy) flags.push(flagOf("info", "commission_assumed", { percent: assumptions.fallbackCommissionPercent }));
  if (listing.tenantOccupied) flags.push(flagOf("info", "tenant_occupied"));
  if (benchmark && benchmarkDeltaPct != null && listing.propertyType === "apartment") {
    if (benchmarkDeltaPct <= -8) {
      flags.push(flagOf("good", "below_city_guide", { percent: Math.abs(Math.round(benchmarkDeltaPct)), guide: benchmark.eurPerM2 }));
    } else if (benchmarkDeltaPct >= 18) {
      flags.push(flagOf("warn", "above_city_guide", { percent: Math.round(benchmarkDeltaPct), guide: benchmark.eurPerM2 }));
    }
  }
  // The budget is the owner's hard limit: the flag and the cap on the score share this.
  const overBudget = Boolean(buy && assumptions.monthlyBudgetEur && budgetedMonthly != null && budgetedMonthly > assumptions.monthlyBudgetEur);
  if (overBudget) flags.push(flagOf("warn", "over_budget", monthlyOwnShareEur != null ? { ownShare: 1 } : {}));
  if (incomeSharePercent != null && incomeSharePercent > HIGH_INCOME_SHARE_PCT) {
    flags.push(flagOf("warn", "income_share_high", { percent: Math.round(incomeSharePercent * 10) / 10, ...(buy ? {} : { rent: 1 }) }));
  }
  if (reserveAfterPurchaseEur != null && reserveAfterPurchaseEur < 0) flags.push(flagOf("bad", "reserve_negative", { short: -reserveAfterPurchaseEur }));
  if (listing.yearBuilt != null && listing.yearBuilt >= 2020) flags.push(flagOf("good", "new_build"));
  if (listing.energyClass && ["A+", "A", "B"].includes(listing.energyClass)) flags.push(flagOf("good", "energy_good", { energyClass: listing.energyClass }));
  if (/zwangsversteigerung|foreclosure/i.test(`${listing.title} ${listing.snippet}`)) flags.push(flagOf("warn", "foreclosure"));
  const landFlag = landValueFlag(buy, listing, price, pricePerLivingM2, market.bodenrichtwert);
  if (landFlag) flags.push(landFlag);
  const bandFlag = districtBandFlag(buy, listing, pricePerLivingM2, market.districtSaleBand);
  if (bandFlag) flags.push(bandFlag);

  // Flags. Only the price cut and the time on the market also reach a score, as one bonus on the price subscore.
  if (buy && parkingEur != null && parkingUnitEur != null && parkingSpaces != null) {
    const params: MessageParams = { spaces: parkingSpaces, unit: parkingUnitEur, total: parkingEur };
    if (parkingSpacesAssumed) params.assumed = 1;
    if (parkingSpaces > 1) params.difference = parkingEur - parkingUnitEur;
    flags.push(flagOf("info", "parking_separate", params));
  }
  const history = market.history;
  if (buy && history && priceCutBy(history, CUT_PCT)) {
    flags.push(
      flagOf(priceCutBy(history, LARGE_CUT_PCT) ? "good" : "info", "price_reduced", {
        down: Math.abs(Math.round(history.totalChangeEur ?? 0)),
        percent: Math.abs(Math.round(history.totalChangePct * 10) / 10),
        first: history.firstKnownPriceEur,
        times: history.reductions,
      }),
    );
  }
  if (buy && history && longOnline(history)) flags.push(flagOf("info", "long_on_market", { days: history.daysOnMarket }));
  if (buy && pricePerLivingM2 != null && listing.portalMarketEurPerM2 != null && listing.portalMarketEurPerM2 > 0) {
    const gap = ((pricePerLivingM2 - listing.portalMarketEurPerM2) / listing.portalMarketEurPerM2) * 100;
    if (Math.abs(gap) >= 8) {
      const params = { percent: Math.round(Math.abs(gap)), estimate: Math.round(listing.portalMarketEurPerM2) };
      flags.push(flagOf("info", gap < 0 ? "below_portal_estimate" : "above_portal_estimate", params));
    }
  }
  const levy = findings.find((finding) => finding.key === "special_levy");
  if (buy && levy) flags.push(flagOf("warn", "special_levy", { quote: levy.snippet }));
  const leaseText = findings.find((finding) => finding.key === "leasehold");
  if (buy && leaseText && !listing.leasehold) flags.push(flagOf("warn", "leasehold_in_text", { quote: leaseText.snippet }));

  if (buy) flags.push(...plotFlags(listing, market.now));

  const energyApplicable = listing.propertyType !== "land" && buy;
  let energyScore = 35;
  let energyNote = note("energy_missing");
  if (listing.energyClass && CLASS_SCORE[listing.energyClass] != null) {
    energyScore = CLASS_SCORE[listing.energyClass];
    energyNote = note(listing.energyKwh == null ? "energy_class_estimated" : "energy_class", { energyClass: listing.energyClass });
  } else if (listing.energyKwh != null) {
    energyScore = clamp(lerp(listing.energyKwh, [[30, 100], [50, 90], [75, 78], [100, 64], [130, 50], [160, 36], [200, 22], [250, 8]]));
    energyNote = note("energy_kwh", { kwh: Math.round(listing.energyKwh) });
  }
  // One adjustment for the heating, never a stack: the worst applicable penalty, or a bonus only when there is none.
  const nowYear = market.nowYear ?? new Date().getFullYear();
  const heatingAge = market.heatingReplacedYear != null ? nowYear - market.heatingReplacedYear : null;
  // Direct electric heat is priced at the owner's electricity rate but takes no energy adjustment, deliberately: only oil,
  // night storage and gas are penalised, as before, and the energy class already carries the electric case.
  // A stated heat pump or district heat is not made old by a boiler's age.
  const oldHeating = heatingAge != null && heatingAge >= 30 && fuel !== "heatpump" && fuel !== "district";
  if (oilOrStorage) {
    energyScore = clamp(energyScore - 12);
    energyNote.params.adjustment = "oil";
  } else if (gas) {
    energyScore = clamp(energyScore - 8);
    energyNote.params.adjustment = "gas";
  } else if (oldHeating) {
    energyScore = clamp(energyScore - 8);
    Object.assign(energyNote.params, { adjustment: "heating_age", heatingYear: market.heatingReplacedYear });
  } else if (fuel === "heatpump" || fuel === "district") {
    energyScore = clamp(energyScore + 5);
    energyNote.params.adjustment = "heatpump";
  }
  if (market.energySourceFromDescription) energyNote.params.fromDescription = 1;

  // The last resort, after a target and a guide price. A band for another property type is never used.
  const districtBand = market.districtSaleBand?.kind === listing.propertyType ? market.districtSaleBand : null;
  const districtRange = buy && reference == null && districtBand ? bandRange(districtBand.band) : null;

  let priceScore = 58;
  let priceNote = note("price_none");
  if (listing.leasehold) {
    priceScore = Math.min(priceScore, 42);
    priceNote = note("price_leasehold");
  }
  if (pricePerLivingM2 != null && reference != null && !listing.leasehold) {
    const ratio = pricePerLivingM2 / reference;
    priceScore = clamp(lerp(ratio, PRICE_CURVE));
    priceNote = note(target != null ? "price_target" : "price_guide", {
      reference: Math.round(reference),
      ...(typeTarget != null && targetType ? { targetType } : {}),
    });
  } else if (pricePerLivingM2 != null && districtBand && districtRange && !listing.leasehold) {
    const { floor, ceiling } = districtRange;
    let position: "below" | "inside" | "above" = "inside";
    if (floor != null && pricePerLivingM2 < floor) {
      position = "below";
      priceScore = clamp(lerp(pricePerLivingM2 / floor, PRICE_CURVE));
    } else if (ceiling == null) {
      // No upper end, so the band cannot show that a price is high. The score stays neutral.
      priceScore = 58;
    } else if (pricePerLivingM2 >= ceiling) {
      position = "above";
      priceScore = clamp(lerp(pricePerLivingM2 / ceiling, PRICE_CURVE));
    } else priceScore = 68;
    priceNote = note("price_district_band", { position, year: districtBand.year, name: districtBand.name, band: districtBand.band });
    if (ceiling == null) priceNote.params.open = 1;
  } else if (listing.propertyType === "land" && pricePerPlotM2 != null) {
    priceNote = note("price_plot");
    priceScore = 55;
  }
  if (listing.leasehold && pricePerLivingM2 != null) {
    priceScore = Math.min(priceScore, 42);
    priceNote = note("price_leasehold_m2");
  }

  const priceApplicable = buy && (pricePerLivingM2 != null || pricePerPlotM2 != null);
  const bonus = priceApplicable && !listing.leasehold && history ? negotiationBonus(history) : null;
  if (bonus) {
    priceScore = clamp(priceScore + bonus.points);
    Object.assign(priceNote.params, bonus.params);
  }

  let costScore = 50;
  let costNote = note("costs_no_state");
  const costApplicable = Boolean(buy && price != null && extraEur != null && price > 0);
  if (costApplicable && price != null && extraEur != null) {
    const load = extraEur / (price + (parkingEur ?? 0));
    costScore = clamp(lerp(load, [[0.06, 94], [0.1, 74], [0.14, 46], [0.18, 24], [0.22, 10]]));
    costNote = note("costs_load", { percent: Math.round(load * 1000) / 10 });
    if (parkingEur != null) costNote.params.parking = 1;
    if (commissionAssumed) costNote.params.commissionAssumed = 1;
  }

  let budgetScore = 60;
  let budgetNote = note("budget_none");
  const budgetApplicable = Boolean(buy && budgetedMonthly != null && assumptions.monthlyBudgetEur && assumptions.monthlyBudgetEur > 0);
  if (budgetApplicable && assumptions.monthlyBudgetEur && budgetedMonthly != null) {
    const ratio = budgetedMonthly / assumptions.monthlyBudgetEur;
    budgetScore = clamp(lerp(ratio, [[0.7, 100], [1, 70], [1.15, 40], [1.4, 12]]));
    budgetNote = ratio <= 1 ? note("budget_inside") : note("budget_over", { percent: Math.round((ratio - 1) * 100) });
  }

  // A plot has no rooms, building year, energy certificate or heating, so those are not asked of it.
  const dataChecks = listing.propertyType === "land"
    ? [price != null, plot != null, listing.city.trim().length > 0, state.id != null]
    : [
      price != null,
      living != null || plot != null,
      listing.rooms != null,
      listing.city.trim().length > 0,
      state.id != null,
      listing.yearBuilt != null,
      listing.energyClass != null || listing.energyKwh != null,
      listing.heating != null,
    ];
  const dataScore = Math.round((dataChecks.filter(Boolean).length / dataChecks.length) * 100);
  const dataNote = note("data_fields", { present: dataChecks.filter(Boolean).length, total: dataChecks.length });
  const parts: Subscore[] = [
    subscoreOf("price", priceScore, 0.35, priceNote, priceApplicable),
    subscoreOf("energy", energyScore, 0.25, energyNote, energyApplicable),
    subscoreOf("costs", costScore, 0.15, costNote, costApplicable),
    subscoreOf("budget", budgetScore, 0.15, budgetNote, budgetApplicable),
    subscoreOf("data", dataScore, 0.1, dataNote, true),
  ];
  const used = parts.filter((part) => part.applicable);
  const weightSum = used.reduce((sum, part) => sum + part.weight, 0) || 1;
  const normalized = parts.map((part) => ({ ...part, weight: part.applicable ? part.weight / weightSum : 0, score: Math.round(part.score) }));
  // Rentals and plots are never scored. A plot keeps a verdict of its own, so nothing reads it as a rental.
  const plotListing = listing.propertyType === "land";
  const weighted = buy && !plotListing ? Math.round(normalized.filter((part) => part.applicable).reduce((sum, part) => sum + part.score * part.weight, 0)) : null;
  const scoreCappedByBudget = overBudget && weighted != null && weighted >= WORTH_A_LOOK;
  const score = scoreCappedByBudget ? WORTH_A_LOOK - 1 : weighted;
  const verdict = plotListing ? "not scored" : score == null ? "rent" : score >= 80 ? "workable" : score >= WORTH_A_LOOK ? "worth a look" : score >= 50 ? "mixed" : "careful";

  return {
    offer: listing.offer, stateId: state.id, stateName: stateInfo?.name ?? null, stateSource: state.source,
    pricePerLivingM2, pricePerPlotM2, pricePerRoom, rentPerM2, transferTaxPercent, transferTaxEur, notaryEur, registerEur,
    commissionPercent, commissionAssumed, commissionEur, parkingEur, parkingUnitEur, parkingSpaces, parkingSpacesAssumed,
    extraEur, worksEur, cashToCloseEur, equityEur, loanEur, equityCoversCosts,
    monthlyDebt, initialRepaymentPercent, fixedYears, remainingDebtEur, refinanceMonthlyPlus1Eur, refinanceMonthlyPlus2Eur,
    specialRepaymentEurYear, debtFreeAfterYears, secondLoan, monthlyHeating, annualHeating, heatingCountedInCondoFee, heatingKwh: kwh,
    heatingEuroPerKwh: listing.propertyType === "land" ? null : euroKwh, monthlyCondoFee, monthlyGroundRent, monthlyMaintenance, monthlyPropertyTax, monthlyInsurance, monthlyRunning, monthlyTotal,
    monthlyPartial, grossYield, monthlyRentEur, monthlyAfterRentEur, monthlyOwnShareEur, netYield, incomeSharePercent, reserveAfterPurchaseEur, benchmark, benchmarkDeltaPct, subscores: normalized, score, scoreCappedByBudget, verdict, flags,
  };
}
