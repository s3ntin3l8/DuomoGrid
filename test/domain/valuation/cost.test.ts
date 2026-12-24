import {
  costValue,
  landValue,
  remainingLife,
  type CostInput,
  type CostSteps,
} from "../../../src/domain/valuation/cost.js";
import { NHK_2010 } from "../../../src/domain/valuation/tables.js";

// An invented house.
const HOUSE: CostInput = {
  landEurPerM2: 400,
  plotAreaM2: 500,
  ownershipShare: 1,
  grossFloorAreaM2: 250,
  kind: "detached",
  storeys: 2,
  cellar: true,
  attic: "converted",
  level: 3,
  constructionCostIndex: 180,
  age: 25,
  modernisationPoints: 0,
  outdoorWorksEur: 10_000,
};

function steps(input: CostInput): CostSteps {
  const result = costValue(input);
  if (result.value == null) throw new Error(`missing: ${result.missing.join(", ")}`);
  return result;
}

describe("landValue", () => {
  it("takes the co-ownership share, 1 by default", () => {
    expect(landValue({ landEurPerM2: 400, plotAreaM2: 500 })).toBe(200_000);
    expect(landValue({ landEurPerM2: 400, plotAreaM2: 500, ownershipShare: 0.25 })).toBe(50_000);
  });
});

describe("remainingLife", () => {
  it.each([
    [50, 6, 36.83],
    [60, 0, 20.75],
    [80, 0, 12],
    [25, 0, 55],
  ])("age %d with %d points", (age, modernisationPoints, years) => {
    expect(remainingLife({ age, modernisationPoints })).toBeCloseTo(years, 2);
  });

  it("counts a future building year as age 0", () => {
    expect(remainingLife({ age: -3, modernisationPoints: 20 })).toBe(80);
  });

  it("gives a building older than its total life what it had at 80 years", () => {
    expect(remainingLife({ age: 150, modernisationPoints: 0 })).toBeCloseTo(12, 6);
    for (let modernisationPoints = 0; modernisationPoints <= 20; modernisationPoints++) {
      expect(remainingLife({ age: 200, modernisationPoints })).toBe(
        remainingLife({ age: 80, modernisationPoints }),
      );
    }
  });

  it.each([-1, 21, 2.5, Number.NaN])("refuses %d points", (modernisationPoints) => {
    expect(remainingLife({ age: 30, modernisationPoints })).toBeNull();
  });
});

describe("costValue", () => {
  it("values the invented house step by step", () => {
    const result = steps(HOUSE);
    expect(result).toEqual({
      landEur: 200_000,
      costFigureEurPerM2: 835,
      newBuildCostEur: 375_750,
      remainingLifeYears: 55,
      ageFactor: 0.6875,
      buildingEur: 258_328,
      outdoorWorksEur: 10_000,
      outdoorWorksGiven: true,
      preliminaryEur: 468_328,
      marketFactor: expect.closeTo(1.265, 4),
      marketFactorSource: "taxTable",
      value: 592_000,
    });
  });

  it("reports outdoor works that were not given", () => {
    const result = steps({ ...HOUSE, outdoorWorksEur: null });
    expect(result.outdoorWorksEur).toBe(0);
    expect(result.outdoorWorksGiven).toBe(false);
    expect(result.preliminaryEur).toBe(458_328);
  });

  it("defaults the share to 1", () => {
    expect(steps({ ...HOUSE, ownershipShare: null }).landEur).toBe(200_000);
  });

  it("interpolates between two standard levels", () => {
    expect(steps({ ...HOUSE, level: 3.6 }).costFigureEurPerM2).toBeCloseTo(937, 6);
  });

  it.each([
    "landEurPerM2",
    "plotAreaM2",
    "grossFloorAreaM2",
    "kind",
    "storeys",
    "cellar",
    "attic",
    "level",
    "constructionCostIndex",
    "age",
    "modernisationPoints",
  ] as const)("names a missing %s", (name) => {
    expect(costValue({ ...HOUSE, [name]: null })).toEqual({ value: null, missing: [name] });
    expect(costValue({ ...HOUSE, [name]: undefined })).toEqual({ value: null, missing: [name] });
  });

  it.each([
    ["landEurPerM2", 0],
    ["ownershipShare", 1.5],
    ["level", 6],
    ["modernisationPoints", 2.5],
  ] as const)("treats an out of range %s as missing", (name, value) => {
    expect(costValue({ ...HOUSE, [name]: value })).toEqual({ value: null, missing: [name] });
  });

  it("uses the edge of the factor table outside it", () => {
    // Preliminary value far above the 500,000 row: 1.2 at 350 and 1.3 at 500 EUR per m².
    const large = steps({ ...HOUSE, outdoorWorksEur: 441_672 });
    expect(large.preliminaryEur).toBe(900_000);
    expect(large.marketFactor).toBeCloseTo(1.2 + 0.1 / 3, 10);
    // Land above the 1,000 column, preliminary value above the last row.
    expect(steps({ ...HOUSE, landEurPerM2: 1400 }).marketFactor).toBeCloseTo(1.4, 10);
  });

  it("prefers the owner's factor", () => {
    const result = steps({ ...HOUSE, marketFactor: 1.1 });
    expect(result.marketFactor).toBe(1.1);
    expect(result.marketFactorSource).toBe("owner");
    expect(result.value).toBe(515_000);
  });
});

describe("NHK 2010", () => {
  const rows = Object.entries(NHK_2010).flatMap(([cellar, byStoreys]) =>
    Object.entries(byStoreys).flatMap(([storeys, byAttic]) =>
      Object.entries(byAttic).flatMap(([attic, byKind]) =>
        Object.entries(byKind).map(
          ([kind, levels]) => [`${cellar} ${storeys} ${attic} ${kind}`, levels] as const,
        ),
      ),
    ),
  );

  it("has 36 rows", () => {
    expect(rows).toHaveLength(36);
  });

  it.each(rows)("%s has five rising values", (_name, levels) => {
    expect(levels).toHaveLength(5);
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeGreaterThan(levels[i - 1]);
  });
});
