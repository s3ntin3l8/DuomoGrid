/** The facts of a listing that can be corrected, checked for the route and the MCP tool alike. */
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
};

function owns(body: object, key: string) {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function optionalPositive(value: unknown, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return { ok: true, value };
  return { ok: false, error: `${label} must be a positive number, or empty.` };
}

export function readFacts(body: Record<string, unknown>): { ok: true; facts: FactPatch } | { ok: false; error: string } {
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
    const value = body.yearBuilt;
    if (value === null || value === "") facts.yearBuilt = null;
    else if (typeof value === "number" && Number.isInteger(value) && value >= 1600 && value <= 2100) facts.yearBuilt = value;
    else return { ok: false, error: "Year built must be an integer from 1600 to 2100, or empty." };
  }
  if (owns(body, "energyClass")) {
    const value = body.energyClass;
    if (value === null || value === "") facts.energyClass = null;
    else if (typeof value === "string" && ENERGY_CLASSES.has(value)) facts.energyClass = value;
    else return { ok: false, error: "Energy class must be A+ to H, or empty." };
  }
  return { ok: true, facts };
}
