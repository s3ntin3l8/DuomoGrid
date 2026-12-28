import { OFFER_ANSWERS, PASS_REASONS } from "../domain/offer.js";
import { MAX_UNIT_LABEL, MAX_UNITS } from "../domain/units.js";
import { LISTING_STATUSES, STATES } from "../domain/types.js";

const ENERGY_CLASSES = ["A+", "A", "B", "C", "D", "E", "F", "G", "H"];

/**
 * What can be changed on a saved listing, without its id. Every key is one `PATCH /listings/:id` takes, and
 * `update_listing` refuses any other. A type includes "null" only where the server takes it.
 */
export const LISTING_CHANGES_SCHEMA = {
  type: "object" as const,
  properties: {
    status: { type: "string", enum: LISTING_STATUSES, description: "won: the household bought or rented it." },
    notes: { type: "string", description: "User notes on the listing (up to 4000 chars)." },
    offerEur: { type: ["integer", "null"], description: "The amount offered in EUR, for purchases only. null clears it." },
    offerMadeOn: { type: ["string", "null"], description: "The day the offer was made, YYYY-MM-DD. null clears it." },
    offerAnswer: { type: ["string", "null"], enum: [...OFFER_ANSWERS, null], description: "null clears it." },
    counterEur: {
      type: ["integer", "null"],
      description: 'The counter-offer in EUR. Only with offerAnswer "countered"; send null when the answer changes. null clears it.',
    },
    passReason: { type: ["string", "null"], enum: [...PASS_REASONS, null], description: "null clears it." },
    agreedPriceEur: {
      type: ["integer", "null"],
      description: "The price agreed on in EUR for a listing bought, or the monthly cold rent for one rented. null clears it.",
    },
    agreedOn: { type: ["string", "null"], description: "The day it was agreed on, YYYY-MM-DD. null clears it." },
    renovationEur: {
      type: ["number", "null"],
      description: "The owner's renovation budget in EUR, for purchases only. null clears it.",
    },
    heatingInCondoFee: {
      type: ["boolean", "null"],
      description:
        "true when the condo fee already includes heating, so the heating estimate is not added to the monthly total. Only for a purchase with a condo fee. null clears it.",
    },
    valuation: {
      type: ["object", "null"],
      description:
        "What the owner knows for the value estimate, for purchases only. Merged key by key: null clears a key, and valuation: null clears all.",
      properties: {
        landEurPerM2: { type: ["number", "null"], description: "Land value in EUR per m² of land." },
        ownershipShare: { type: ["number", "null"], description: "Co-ownership share, above 0 and at most 1." },
        grossFloorAreaM2: { type: ["number", "null"], description: "Gross floor area in m²." },
        outdoorWorksEur: { type: ["number", "null"], description: "Value of the outdoor works in EUR." },
        kind: { type: ["string", "null"], enum: ["detached", "end", "middle", null] },
        storeys: { type: ["integer", "null"], enum: [1, 2, null] },
        cellar: { type: ["boolean", "null"] },
        attic: { type: ["string", "null"], enum: ["converted", "unconverted", "flat", null] },
        standardLevel: { type: ["number", "null"], description: "1 to 5, decimals allowed." },
        modernisationPoints: { type: ["integer", "null"], description: "0 to 20." },
        costMarketFactor: { type: ["number", "null"], description: "0.1 to 5." },
        yieldPercent: { type: ["number", "null"], description: "Yield in percent, above 0, at most 15." },
        rentEurPerM2: { type: ["number", "null"], description: "Monthly cold rent in EUR per m²." },
        parkingRentEur: { type: ["number", "null"], description: "Monthly rent of all parking spaces in EUR." },
        homes: { type: ["integer", "null"], description: "Number of homes in the building." },
        comparableEurPerM2: { type: ["number", "null"], description: "Sale price of similar homes in EUR per m²." },
        sourceNote: { type: ["string", "null"], description: "Where the figures come from, up to 200 chars." },
        rentIndex: {
          type: ["object", "null"],
          description: "The home's Mietspiegel features: the id of a stored rent index and the keys of the options that apply.",
          properties: { id: { type: "string" }, options: { type: "array", items: { type: "string" } } },
          required: ["id", "options"],
        },
      },
    },
    priceEur: {
      type: ["number", "null"],
      description: "The price in EUR; for a rental the monthly cold rent. A change is recorded in the price history. null clears it.",
    },
    livingAreaM2: { type: ["number", "null"], description: "Living area in m². null clears it." },
    plotAreaM2: { type: ["number", "null"], description: "Plot area in m². null clears it." },
    rooms: { type: ["number", "null"], description: "Number of rooms. null clears it." },
    city: { type: ["string", "null"], description: "Town. null clears it." },
    district: { type: ["string", "null"], description: "District of the town. null clears it." },
    state: {
      type: ["string", "null"],
      enum: [...STATES.map((state) => state.id), null],
      description: "German state. null clears it.",
    },
    propertyType: { type: "string", enum: ["apartment", "house", "land", "multi", "other"] },
    yearBuilt: { type: ["integer", "null"], description: "Year built, 1600 to 2100. null clears it." },
    energyClass: { type: ["string", "null"], enum: [...ENERGY_CLASSES, null], description: "null clears it." },
    condoFeeEur: {
      type: ["number", "null"],
      description: "The condo fee (Hausgeld) in EUR per month, above 0, for purchases only. null clears it.",
    },
    commissionPercent: {
      type: ["number", "null"],
      description:
        "The buyer's commission in percent of the price, 0 to 10, for purchases only. 0 means no commission; null clears it.",
    },
    energySource: {
      type: ["string", "null"],
      description: "The heating's fuel, such as Gas, Öl, Fernwärme, Wärmepumpe, Pellets or Strom. null clears it.",
    },
    heatingSystem: { type: ["string", "null"], maxLength: 80, description: "Kind of heating, up to 80 characters. null clears it." },
    energyKwh: { type: ["number", "null"], description: "Energy figure in kWh per m² and year, above 0, at most 1000. null clears it." },
    yearRefurbished: { type: ["integer", "null"], description: "Year of the last refurbishment, 1600 to 2100. null clears it." },
    street: {
      type: ["string", "null"],
      maxLength: 120,
      description: "Street and house number. Does not move the map point. null clears it.",
    },
    postalCode: { type: ["string", "null"], description: "Five digits. Does not move the map point. null clears it." },
    latitude: {
      type: "number",
      description: "Latitude of the map point in decimal degrees (WGS 84). Send it together with longitude.",
    },
    longitude: {
      type: "number",
      description: "Longitude of the map point in decimal degrees (WGS 84). Send it together with latitude.",
    },
    clearPoint: { type: "boolean", description: "true removes the map point. Not together with latitude or longitude." },
    plannedLivingAreaM2: {
      type: ["number", "null"],
      description: "Living area in m² of the house planned on a building plot, for plots only. null clears it.",
    },
    units: {
      type: "array",
      maxItems: MAX_UNITS,
      description:
        "The units of a multi-family house for sale. Replaces the whole list, so send every unit to keep; an empty list removes all.",
      items: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: MAX_UNIT_LABEL },
          areaM2: { type: ["number", "null"], description: "Living area in m². null when unknown." },
          coldRentEur: {
            type: ["number", "null"],
            description: "Monthly cold rent in EUR. null when unknown, and always on a vacant unit.",
          },
          vacant: { type: "boolean" },
        },
        required: ["label", "vacant"],
      },
    },
    offline: { type: "boolean", description: "true marks the listing as gone from the portal, false removes the mark." },
  },
};
