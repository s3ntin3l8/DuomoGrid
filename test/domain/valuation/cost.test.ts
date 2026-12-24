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
    expect(landValue({ landEurPerM2: 400, plotAreaM2: 500, ownershipShare: null })).toBe(200_000);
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
    ["kind", "row"],
    ["storeys", 3],
    ["attic", "none"],
    ["marketFactor", 0],
    ["marketFactor", -1],
    ["marketFactor", Number.NaN],
  ] as const)("treats an out of range %s as missing", (name, value) => {
    // As it could arrive from JSON, outside the declared types.
    expect(costValue({ ...HOUSE, [name]: value } as CostInput)).toEqual({ value: null, missing: [name] });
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

  // BewG Anlage 24, levels 1 to 5.
  const published: [string, number[]][] = [
    ["cellar 1 converted detached", [655, 725, 835, 1005, 1260]],
    ["cellar 1 converted end", [615, 685, 785, 945, 1180]],
    ["cellar 1 converted middle", [575, 640, 735, 885, 1105]],
    ["cellar 1 unconverted detached", [545, 605, 695, 840, 1050]],
    ["cellar 1 unconverted end", [515, 570, 655, 790, 985]],
    ["cellar 1 unconverted middle", [480, 535, 615, 740, 925]],
    ["cellar 1 flat detached", [705, 785, 900, 1085, 1360]],
    ["cellar 1 flat end", [665, 735, 845, 1020, 1275]],
    ["cellar 1 flat middle", [620, 690, 795, 955, 1195]],
    ["cellar 2 converted detached", [655, 725, 835, 1005, 1260]],
    ["cellar 2 converted end", [615, 685, 785, 945, 1180]],
    ["cellar 2 converted middle", [575, 640, 735, 885, 1105]],
    ["cellar 2 unconverted detached", [570, 635, 730, 880, 1100]],
    ["cellar 2 unconverted end", [535, 595, 685, 825, 1035]],
    ["cellar 2 unconverted middle", [505, 560, 640, 775, 965]],
    ["cellar 2 flat detached", [665, 740, 850, 1025, 1285]],
    ["cellar 2 flat end", [625, 695, 800, 965, 1205]],
    ["cellar 2 flat middle", [585, 650, 750, 905, 1130]],
    ["noCellar 1 converted detached", [790, 875, 1005, 1215, 1515]],
    ["noCellar 1 converted end", [740, 825, 945, 1140, 1425]],
    ["noCellar 1 converted middle", [695, 770, 885, 1065, 1335]],
    ["noCellar 1 unconverted detached", [585, 650, 745, 900, 1125]],
    ["noCellar 1 unconverted end", [550, 610, 700, 845, 1055]],
    ["noCellar 1 unconverted middle", [515, 570, 655, 790, 990]],
    ["noCellar 1 flat detached", [920, 1025, 1180, 1420, 1775]],
    ["noCellar 1 flat end", [865, 965, 1105, 1335, 1670]],
    ["noCellar 1 flat middle", [810, 900, 1035, 1250, 1560]],
    ["noCellar 2 converted detached", [720, 800, 920, 1105, 1385]],
    ["noCellar 2 converted end", [675, 750, 865, 1040, 1300]],
    ["noCellar 2 converted middle", [635, 705, 810, 975, 1215]],
    ["noCellar 2 unconverted detached", [620, 690, 790, 955, 1190]],
    ["noCellar 2 unconverted end", [580, 645, 745, 895, 1120]],
    ["noCellar 2 unconverted middle", [545, 605, 695, 840, 1050]],
    ["noCellar 2 flat detached", [785, 870, 1000, 1205, 1510]],
    ["noCellar 2 flat end", [735, 820, 940, 1135, 1415]],
    ["noCellar 2 flat middle", [690, 765, 880, 1060, 1325]],
  ];

  it("has 36 rows", () => {
    expect(rows).toHaveLength(36);
  });

  it("matches the published figures", () => {
    expect(Object.fromEntries(rows)).toEqual(Object.fromEntries(published));
  });

  it.each(rows)("%s has five rising values", (_name, levels) => {
    expect(levels).toHaveLength(5);
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeGreaterThan(levels[i - 1]);
  });
});
