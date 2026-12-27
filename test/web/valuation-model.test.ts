import { describe, expect, it } from "vitest";
import {
  askingWording,
  disagrees,
  gaps,
  grossFloorArea,
  LEVEL_PARTS,
  modernisationPoints,
  parseShare,
  POINT_PARTS,
  readFigure,
  valuationPatch,
  weightedLevel,
  type LevelPart,
} from "../../web/src/valuationModel";
import type { Valuation } from "../../web/src/api";

const all = <K extends string>(parts: readonly { key: K }[], value: number) =>
  Object.fromEntries(parts.map(({ key }) => [key, value])) as Record<K, number>;

describe("co-ownership share", () => {
  it("reads a fraction and a decimal", () => {
    expect(parseShare("225/1000")).toBe(0.225);
    expect(parseShare(" 225 / 1.000 ")).toBe(0.225);
    expect(parseShare("0.225")).toBe(0.225);
    expect(parseShare("0,225")).toBe(0.225);
    expect(parseShare("")).toBeNull();
  });

  it.each(["0", "1.2", "1001/1000", "1/0", "/1000", "225/", "1/2/3", "a quarter"])("refuses %s", (text) => {
    expect(parseShare(text)).toBeUndefined();
  });
});

describe("the helpers", () => {
  it("adds up the levels of the gross floor area", () => {
    expect(grossFloorArea([{ length: 10, width: 8 }, { length: 10, width: 8.5 }, { length: 4, width: 3 }])).toBe(177);
    expect(grossFloorArea([{ length: 10, width: 8 }, { length: null, width: 8 }])).toBeNull();
    expect(grossFloorArea([])).toBeNull();
  });

  it("weighs the nine parts to 100", () => {
    expect(LEVEL_PARTS).toHaveLength(9);
    expect(LEVEL_PARTS.reduce((sum, part) => sum + part.weight, 0)).toBe(100);
    expect(weightedLevel(all(LEVEL_PARTS, 3))).toBe(3);
    const four: LevelPart[] = ["outerWalls", "roof", "windows", "bathrooms", "heating", "technical"];
    expect(weightedLevel({ ...all(LEVEL_PARTS, 3), ...Object.fromEntries(four.map((key) => [key, 4])) })).toBe(3.73);
    expect(weightedLevel({ roof: 3 })).toBeNull();
  });

  it("gives at most 20 modernisation points", () => {
    expect(POINT_PARTS.reduce((sum, part) => sum + part.max, 0)).toBe(20);
    expect(modernisationPoints(all(POINT_PARTS, 9))).toBe(20);
    expect(modernisationPoints({ roof: 4, heating: 1 })).toBe(5);
    expect(modernisationPoints({})).toBe(0);
  });
});

describe("the asking price against the estimate", () => {
  it("reads a price inside a band as within it, not as 0 percent above", () => {
    expect(askingWording(0, true)).toEqual({ kind: "within" });
    expect(askingWording(0, false)).toEqual({ kind: "matches" });
    expect(askingWording(8, false)).toEqual({ kind: "above", percent: 8, range: false });
    expect(askingWording(-3.5, true)).toEqual({ kind: "below", percent: 3.5, range: true });
  });
});

describe("disagreeing methods", () => {
  const of = (...values: (number | { low: number | null; high: number | null } | null)[]) => {
    const [cost, comparison, income] = values.map((value) => (value == null ? null : { value }));
    return disagrees({ cost: cost ?? null, comparison: comparison ?? null, income: income ?? null } as unknown as Pick<
      Valuation,
      "cost" | "comparison" | "income"
    >);
  };

  it("needs two methods more than 25 percent apart", () => {
    expect(of(400_000, 500_000)).toBe(false);
    expect(of(400_000, 501_000)).toBe(true);
    expect(of(null, { low: 200_000, high: 400_000 })).toBe(false);
    expect(of(200_000, { low: 400_000, high: null })).toBe(true);
  });
});

describe("what is saved", () => {
  it("sends only what was typed, and an emptied field as null", () => {
    expect(valuationPatch({ ownershipShare: "225/1000", kind: "end", storeys: "2", cellar: "false", yieldPercent: "" })).toEqual({
      patch: { ownershipShare: 0.225, kind: "end", storeys: 2, cellar: false, yieldPercent: null },
      invalid: [],
    });
  });

  it("names what the server would refuse", () => {
    expect(valuationPatch({ standardLevel: "6", modernisationPoints: "2.5", homes: "4" })).toEqual({
      patch: { homes: 4 },
      invalid: ["standardLevel", "modernisationPoints"],
    });
    expect(readFigure("outdoorWorksEur", "0")).toBe(0);
    expect(readFigure("landEurPerM2", "0")).toBeUndefined();
  });
});

describe("an emptied choice", () => {
  it("is sent as null", () => {
    expect(valuationPatch({ kind: "" })).toEqual({ patch: { kind: null }, invalid: [] });
  });
});

describe("gaps", () => {
  it("asks only for what a remaining life lacks", () => {
    const inputs = { age: { value: 20 }, modernisationPoints: { value: 4 } } as unknown as Valuation["inputs"];
    expect(gaps(["remainingLifeYears"], inputs)).toEqual([]);
  });

  it("asks for the points once the year is known", () => {
    const inputs = { age: { value: 20 }, modernisationPoints: { value: null } } as unknown as Valuation["inputs"];
    expect(gaps(["remainingLifeYears"], inputs)).toEqual([{ need: "modernisationPoints", target: { field: "modernisationPoints" } }]);
  });

  it("names each need once and where it is entered", () => {
    const inputs = { age: { value: null }, modernisationPoints: { value: null } } as unknown as Valuation["inputs"];
    const missing = ["landValueEur", "landValueEurPerM2", "remainingLifeYears", "level", "constructionCostIndex", "age", "plotAreaM2"];
    expect(gaps(missing, inputs)).toEqual([
      { need: "landEurPerM2", target: { field: "landEurPerM2" } },
      { need: "yearBuilt", target: { fact: "yearBuilt" } },
      { need: "standardLevel", target: { field: "standardLevel" } },
      { need: "constructionCostIndex", target: { index: true } },
      { need: "plotAreaM2", target: { fact: "plotAreaM2" } },
    ]);
  });
});
