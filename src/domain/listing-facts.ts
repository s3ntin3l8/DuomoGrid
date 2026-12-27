/** The facts of a listing that can be corrected, checked for the route and the MCP tool alike. */
import { energySourceOf } from "./ingest.js";
import { STATES } from "./types.js";
import type { ListingInput, PropertyType } from "./types.js";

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
  condoFeeEur?: number | null;
  commissionPercent?: number | null;
  /** Cleared with the percentage, so the portal's wording does not contradict the figure. */
  commissionText?: null;
  energySource?: string | null;
  heatingSystem?: string | null;
  energyKwh?: number | null;
  yearRefurbished?: number | null;
  street?: string | null;
  postalCode?: string | null;
};

function owns(body: object, key: string) {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function optionalPositive(value: unknown, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return { ok: true, value };
  return { ok: false, error: `${label} must be a positive number, or empty.` };
}

/** A text to store, `null` for an empty one. Too long is refused, not cut. */
function optionalText(value: unknown, label: string, max: number): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: `${label} must be text, or empty.` };
  const text = value.trim();
  if (text.length > max) return { ok: false, error: `${label} must be at most ${max} characters.` };
  return { ok: true, value: text || null };
}

function optionalYear(value: unknown, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value === "number" && Number.isInteger(value) && value >= 1600 && value <= 2100) return { ok: true, value };
  return { ok: false, error: `${label} must be an integer from 1600 to 2100, or empty.` };
}

export function readFacts(
  body: Record<string, unknown>,
  row: { offer: string },
): { ok: true; facts: FactPatch } | { ok: false; error: string } {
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
    const parsed = optionalYear(body.yearBuilt, "Year built");
    if (!parsed.ok) return parsed;
    facts.yearBuilt = parsed.value;
  }
  if (owns(body, "yearRefurbished")) {
    const parsed = optionalYear(body.yearRefurbished, "Year refurbished");
    if (!parsed.ok) return parsed;
    facts.yearRefurbished = parsed.value;
  }
  if (owns(body, "energyClass")) {
    const value = body.energyClass;
    if (value === null || value === "") facts.energyClass = null;
    else if (typeof value === "string" && ENERGY_CLASSES.has(value)) facts.energyClass = value;
    else return { ok: false, error: "Energy class must be A+ to H, or empty." };
  }
  if (owns(body, "condoFeeEur")) {
    const parsed = optionalPositive(body.condoFeeEur, "Condo fee");
    if (!parsed.ok) return parsed;
    if (parsed.value != null && row.offer === "rent") return { ok: false, error: "A rental has no condo fee." };
    facts.condoFeeEur = parsed.value;
  }
  if (owns(body, "commissionPercent")) {
    const value = body.commissionPercent === "" ? null : body.commissionPercent;
    if (value !== null && !(typeof value === "number" && value >= 0 && value <= 10)) {
      return { ok: false, error: "Commission must be a number from 0 to 10 percent, or empty." };
    }
    if (value !== null && row.offer === "rent") return { ok: false, error: "A rental has no commission." };
    facts.commissionPercent = value;
    facts.commissionText = null;
  }
  if (owns(body, "energySource")) {
    const value = body.energySource;
    if (value !== null && typeof value !== "string") return { ok: false, error: "The heating's fuel must be text, or empty." };
    facts.energySource = energySourceOf(value);
  }
  if (owns(body, "heatingSystem")) {
    const parsed = optionalText(body.heatingSystem, "Heating system", 80);
    if (!parsed.ok) return parsed;
    facts.heatingSystem = parsed.value;
  }
  if (owns(body, "energyKwh")) {
    const value = body.energyKwh === "" ? null : body.energyKwh;
    if (value !== null && !(typeof value === "number" && value > 0 && value <= 1000)) {
      return { ok: false, error: "Energy demand must be above 0 and at most 1000 kWh per m² and year, or empty." };
    }
    facts.energyKwh = value;
  }
  if (owns(body, "street")) {
    const parsed = optionalText(body.street, "Street", 120);
    if (!parsed.ok) return parsed;
    facts.street = parsed.value;
  }
  if (owns(body, "postalCode")) {
    const parsed = optionalText(body.postalCode, "Postal code", 120);
    if (!parsed.ok || (parsed.value != null && !/^\d{5}$/.test(parsed.value))) {
      return { ok: false, error: "Postal code must be five digits, or empty." };
    }
    facts.postalCode = parsed.value;
  }
  return { ok: true, facts };
}
