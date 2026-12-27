import { describe, expect, it } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { normalizeAssumptions } from "../../src/domain/assumptions.js";
import { buildProject, readPlannedArea } from "../../src/domain/build-project.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

const parsed = parseIngest({ v: 1, title: "Plot", offer: "buy", priceEur: 100000, plotAreaM2: 500, city: "Neenstetten", state: "BW", propertyType: "land", commissionPercent: 0 });
if (!parsed.ok) throw new Error("fixture");
const plot = parsed.listing;
const model = { ...DEFAULT_ASSUMPTIONS, equityMode: "eur" as const, equityEur: 100000, buildEurPerM2: 3000, buildExtraPercent: 20 };

describe("plot plus house", () => {
  it("adds building and ancillary costs, with transfer tax on the plot only", () => {
    const project = buildProject(plot, 140, model)!;
    expect(project).toMatchObject({
      buildingEur: 420000,
      ancillaryEur: 84000,
      transferTaxEur: 5000,
      // Transfer tax, 1.5 percent notary and 0.5 percent land register on 100,000.
      purchaseCostsEur: 7000,
      totalEur: 611000,
      equityEur: 100000,
      loanEur: 511000,
    });
    expect(project.loanEur).toBe(project.totalEur - project.equityEur);
    // The annuity over 30 years at 3.6 percent.
    expect(project.monthlyDebt).toBe(2323);
  });

  it("is null when any one input is missing, never 0", () => {
    const missing: [ListingInput, number | null, typeof model][] = [
      [plot, null, model],
      [plot, 140, { ...model, buildEurPerM2: null as never }],
      [plot, 140, { ...model, buildExtraPercent: null as never }],
      [{ ...plot, priceEur: null }, 140, model],
      [{ ...plot, state: null, postalCode: null }, 140, model],
    ];
    for (const [listing, area, assumptions] of missing) expect(buildProject(listing, area, assumptions)).toBeNull();
  });

  it("takes 0 percent as a figure", () => {
    expect(buildProject(plot, 140, { ...model, buildExtraPercent: 0 })).toMatchObject({ ancillaryEur: 0, totalEur: 527000 });
  });

  it("is only for a plot that is for sale", () => {
    for (const propertyType of ["house", "apartment", "multi", "other"] as const) {
      expect(buildProject({ ...plot, propertyType }, 140, model)).toBeNull();
    }
    expect(buildProject({ ...plot, offer: "rent" }, 140, model)).toBeNull();
  });

  it("replaces a renovation budget and leaves the plot's analysis alone", () => {
    const market = { worksEur: 30000 };
    expect(buildProject(plot, 140, model, market)).toEqual(buildProject(plot, 140, model));
    expect(market).toEqual({ worksEur: 30000 });
    expect(analyze(plot, model, { nowYear: 2026 })).toEqual(analyze(plot, { ...model, buildEurPerM2: null, buildExtraPercent: null }, { nowYear: 2026 }));
  });
});

describe("the building figures", () => {
  it("are null until entered, and when impossible", () => {
    const read = (body: object) => {
      const { buildEurPerM2, buildExtraPercent } = normalizeAssumptions(body);
      return [buildEurPerM2, buildExtraPercent];
    };
    expect(read({})).toEqual([null, null]);
    expect(read({ buildEurPerM2: 0, buildExtraPercent: -1 })).toEqual([null, null]);
    expect(read({ buildEurPerM2: -3000, buildExtraPercent: "x" })).toEqual([null, null]);
    expect(read({ buildEurPerM2: 3000, buildExtraPercent: 0 })).toEqual([3000, 0]);
  });

  it("reads a planned area for land only", () => {
    expect(readPlannedArea({}, { propertyType: "house" })).toEqual({ ok: true, changes: {} });
    expect(readPlannedArea({ plannedLivingAreaM2: 140.5 }, { propertyType: "land" })).toEqual({ ok: true, changes: { plannedLivingAreaM2: 140.5 } });
    expect(readPlannedArea({ plannedLivingAreaM2: null }, { propertyType: "land" })).toEqual({ ok: true, changes: { plannedLivingAreaM2: null } });
    for (const plannedLivingAreaM2 of [0, -1, "140", Number.NaN, true]) {
      expect(readPlannedArea({ plannedLivingAreaM2 }, { propertyType: "land" }).ok).toBe(false);
    }
    expect(readPlannedArea({ plannedLivingAreaM2: 140 }, { propertyType: "house" }).ok).toBe(false);
  });
});
