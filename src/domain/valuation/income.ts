/**
 * Income value (Ertragswert) after ImmoWertV 2021 § 28: the net rent above the return on the land,
 * capitalised over the remaining life of the building, plus the land. It is an estimate.
 */
import { roundEuro } from "../reference.js";
import type { PropertyType } from "../types.js";
import { roundToThousand } from "./round.js";

/** Owner's costs from ImmoWertV Anlage 3 at the level of this year. They are not adjusted for inflation. */
const COST_YEAR = 2021;
const ADMIN_EUR_PER_DWELLING = 298;
const ADMIN_EUR_PER_CONDO = 357;
const UPKEEP_EUR_PER_M2 = 11.7;
const RENT_LOSS_SHARE = 0.02;

export type IncomeInput = {
  propertyType: PropertyType;
  livingAreaM2: number | null;
  /** Monthly cold rent per m² of living area. */
  rentEurPerM2: number | null;
  /** Monthly rent for all parking spaces together. Null when there is none. */
  parkingRentEur: number | null;
  /** Value of the whole land share. */
  landValueEur: number | null;
  /** Land value per m² of land. Only the fallback yield needs it. */
  landValueEurPerM2: number | null;
  /** The owner's Liegenschaftszinssatz. It wins over the BewG fallback. */
  yieldPercent: number | null;
  remainingLifeYears: number | null;
  /** Number of homes. Only a `multi` needs it. */
  homes: number | null;
};

export type IncomeMissing =
  | "propertyType"
  | "livingAreaM2"
  | "rentEurPerM2"
  | "landValueEur"
  | "landValueEurPerM2"
  | "yieldPercent"
  | "remainingLifeYears"
  | "homes";

export type IncomeValue =
  | { value: null; missing: IncomeMissing[] }
  | {
      value: number;
      grossRentEur: number;
      costs: { year: number; administrationEur: number; upkeepEur: number; rentLossEur: number; totalEur: number };
      netRentEur: number;
      yieldPercent: number;
      yieldBasis: "owner" | "bewg";
      landValueEur: number;
      /** The yearly return on the land, which the building does not earn. */
      landReturnEur: number;
      /** Net rent less the return on the land. */
      buildingNetRentEur: number;
      remainingLifeYears: number;
      annuityFactor: number;
      /** Negative when the net rent does not cover the return on the land. */
      buildingValueEur: number;
      landReturnNotCovered: boolean;
    };

/**
 * The BewG § 256 rate: a base, less 0.1 points for every full 100 EUR the land value per m² exceeds a
 * threshold, down to a floor. Counted in tenths so that 2.4 stays 2.4.
 */
function fallbackYieldPercent(propertyType: "house" | "apartment", landValueEurPerM2: number): number {
  const { base, floor, threshold } =
    propertyType === "house" ? { base: 25, floor: 15, threshold: 500 } : { base: 30, floor: 20, threshold: 2000 };
  const steps = Math.floor(Math.max(0, landValueEurPerM2 - threshold) / 100);
  return Math.max(floor, base - steps) / 10;
}

function positive(value: number | null): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

export function incomeValue(input: IncomeInput): IncomeValue {
  const { propertyType, livingAreaM2, rentEurPerM2, landValueEur, landValueEurPerM2, remainingLifeYears, homes } = input;
  const ownerYield = positive(input.yieldPercent) ? input.yieldPercent : null;
  // Only a house and an apartment have a published fallback; for a `multi` the owner must enter the rate.
  const yieldPercent =
    ownerYield ??
    ((propertyType === "house" || propertyType === "apartment") && positive(landValueEurPerM2)
      ? fallbackYieldPercent(propertyType, landValueEurPerM2)
      : null);
  const administration =
    propertyType === "house"
      ? ADMIN_EUR_PER_DWELLING
      : propertyType === "apartment"
        ? ADMIN_EUR_PER_CONDO
        : propertyType === "multi" && positive(homes) && Number.isInteger(homes)
          ? ADMIN_EUR_PER_DWELLING * homes
          : null;

  const missing: IncomeMissing[] = [];
  const residential = propertyType === "house" || propertyType === "apartment" || propertyType === "multi";
  if (!residential) missing.push("propertyType");
  if (!positive(livingAreaM2)) missing.push("livingAreaM2");
  if (!positive(rentEurPerM2)) missing.push("rentEurPerM2");
  if (!positive(landValueEur)) missing.push("landValueEur");
  if (yieldPercent == null) {
    if (propertyType === "house" || propertyType === "apartment") missing.push("landValueEurPerM2");
    if (propertyType === "multi") missing.push("yieldPercent");
  }
  if (!positive(remainingLifeYears)) missing.push("remainingLifeYears");
  if (propertyType === "multi" && administration == null) missing.push("homes");
  if (
    !positive(livingAreaM2) ||
    !positive(rentEurPerM2) ||
    !positive(landValueEur) ||
    !positive(remainingLifeYears) ||
    yieldPercent == null ||
    administration == null
  ) {
    return { value: null, missing };
  }

  const grossRent = (rentEurPerM2 * livingAreaM2 + (input.parkingRentEur ?? 0)) * 12;
  const upkeep = UPKEEP_EUR_PER_M2 * livingAreaM2;
  const rentLoss = RENT_LOSS_SHARE * grossRent;
  const costs = administration + upkeep + rentLoss;
  const netRent = grossRent - costs;
  const rate = yieldPercent / 100;
  const landReturn = rate * landValueEur;
  const buildingNetRent = netRent - landReturn;
  const annuityFactor = (1 - (1 + rate) ** -remainingLifeYears) / rate;
  const buildingValue = buildingNetRent * annuityFactor;

  return {
    value: roundToThousand(Math.max(0, buildingValue + landValueEur)),
    grossRentEur: roundEuro(grossRent),
    costs: {
      year: COST_YEAR,
      administrationEur: roundEuro(administration),
      upkeepEur: roundEuro(upkeep),
      rentLossEur: roundEuro(rentLoss),
      totalEur: roundEuro(costs),
    },
    netRentEur: roundEuro(netRent),
    yieldPercent,
    yieldBasis: ownerYield != null ? "owner" : "bewg",
    landValueEur: roundEuro(landValueEur),
    landReturnEur: roundEuro(landReturn),
    buildingNetRentEur: roundEuro(buildingNetRent),
    remainingLifeYears,
    annuityFactor,
    buildingValueEur: roundEuro(buildingValue),
    landReturnNotCovered: buildingNetRent < 0,
  };
}
