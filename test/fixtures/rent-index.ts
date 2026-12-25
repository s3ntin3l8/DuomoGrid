import type { RentIndex } from "../../src/domain/valuation/rent-index.js";

/** An invented city with invented figures. No real Mietspiegel belongs in this repository. */
export const testhausen: RentIndex = {
  id: "testhausen-2025",
  name: "Invented Mietspiegel of Testhausen",
  state: "HE",
  municipalities: ["Testhausen"],
  validFrom: "2025-01-01",
  validUntil: "2099-12-31",
  source: "Invented for the tests",
  area: { min: 25, max: 160 },
  base: [
    { areaFrom: 25, areaTo: 90, eurPerM2: 9 },
    { areaFrom: 90, areaTo: 100, eurPerM2: 8 },
    { areaFrom: 100, areaTo: 160, eurPerM2: 7 },
  ],
  groups: [
    { key: "age", label: "Year built", choose: "one", options: [{ key: "nineties", label: "1990 to 1999", percent: 10, yearFrom: 1990, yearTo: 1999 }] },
    { key: "type", label: "Type of home", choose: "one", options: [{ key: "house", label: "House", percent: 5, propertyTypes: ["house"] }] },
    {
      key: "location",
      label: "Location",
      choose: "one",
      options: [
        { key: "good", label: "Good location", percent: 7 },
        { key: "simple", label: "Simple location", percent: -5 },
      ],
    },
    { key: "lift", label: "Lift", choose: "any", options: [{ key: "lift", label: "Lift", percent: 3 }] },
  ],
};
