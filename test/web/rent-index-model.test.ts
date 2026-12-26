import { describe, expect, it } from "vitest";
import {
  assumedWording,
  chosenOptions,
  expiredWording,
  filledIn,
  outOfRange,
  rentLevelWording,
  summarizeRentIndex,
  withGroupChoice,
} from "../../web/src/rentIndexModel";
import type { RentIndexEstimate } from "../../web/src/api";
import { en } from "../../web/src/i18n/en";
import { rentFromIndex } from "../../src/domain/valuation/rent-index.js";
import { testhausen } from "../fixtures/rent-index.js";

const [age, type, location, lift] = testhausen.groups;
const home = { livingAreaM2: 95, yearBuilt: 1995 as number | null, propertyType: "house" as const };

function estimate(chosen: string[] = [], over: Partial<typeof home> = {}): RentIndexEstimate {
  return rentFromIndex(testhausen, { ...home, ...over }, chosen, "2026-10-01") as RentIndexEstimate;
}

describe("summary of a file", () => {
  it("counts the base rows, finds the lowest and highest rent and lists every group", () => {
    expect(summarizeRentIndex(testhausen)).toMatchObject({
      id: "testhausen-2025",
      municipalities: ["Testhausen"],
      validFrom: "2025-01-01",
      validUntil: "2099-12-31",
      rows: 3,
      lowest: 7,
      highest: 9,
      groups: [
        { label: "Year built", choose: "one", options: [{ label: "1990 to 1999", percent: 10 }] },
        { label: "Type of home" },
        { label: "Location", options: [{ percent: 7 }, { percent: -5 }] },
        { label: "Lift", choose: "any" },
      ],
    });
  });

  it.each([
    ["no object", 3],
    ["a list", [testhausen]],
    ["no name", { ...testhausen, name: undefined }],
    ["no rows", { ...testhausen, base: [] }],
    ["a rent that is text", { ...testhausen, base: [{ eurPerM2: "8" }] }],
    ["a group without options", { ...testhausen, groups: [{ label: "x", choose: "one" }] }],
  ])("reads none from %s", (_, value) => {
    expect(summarizeRentIndex(value)).toBeNull();
  });
});

describe("what a listing decides", () => {
  it("shows the year and the house as filled in, with the reason", () => {
    expect(filledIn(age, estimate(), home)).toEqual([{ option: age.options[0], reasons: [{ kind: "year", year: 1995 }] }]);
    expect(filledIn(type, estimate(), home)).toEqual([{ option: type.options[0], reasons: [{ kind: "type", propertyType: "house" }] }]);
    expect(filledIn(location, estimate(["good"]), home)).toEqual([]);
  });

  it("drops the keys of a \"one\" group that has two, which the server would refuse", () => {
    expect(chosenOptions(testhausen, ["good", "simple", "lift"])).toEqual(["lift"]);
  });

  it("sends only keys the owner may choose", () => {
    expect(chosenOptions(testhausen, ["house", "lift", "gone", "good"])).toEqual(["good", "lift"]);
    expect(withGroupChoice(location, ["good", "lift"], ["simple"])).toEqual(["lift", "simple"]);
    expect(withGroupChoice(location, ["good"], [])).toEqual([]);
  });
});

describe("wording for a group counted as 0", () => {
  it("says it was not chosen, and nothing once it is", () => {
    expect(assumedWording(location, estimate(), home)).toBe("rentIndex.assumed.notChosen");
    expect(assumedWording(lift, estimate(), home)).toBe("rentIndex.assumed.notChosen");
    expect(assumedWording(location, estimate(["good"]), home)).toBeNull();
    expect(assumedWording(age, estimate(), home)).toBeNull();
  });

  it("says a missing year, or that nothing applies", () => {
    const unknown = { ...home, yearBuilt: null };
    expect(assumedWording(age, estimate([], { yearBuilt: null }), unknown)).toBe("rentIndex.assumed.year");
    const flat = { ...home, propertyType: "apartment" as const };
    expect(assumedWording(type, estimate([], { propertyType: "apartment" as never }), flat)).toBe("rentIndex.assumed.none");
  });
});

describe("expired and borrowed", () => {
  const level = (differencePercent: number, warning: boolean) => ({ herePerM2: 8, therePerM2: 10, differencePercent, warning });
  const borrowed = { borrowed: true, city: "Testhausen" };

  it("says an index past its validity has expired, and nothing before that", () => {
    const old = { ...testhausen, validUntil: "2026-09-30" };
    const past = rentFromIndex(old, home, [], "2026-10-01") as RentIndexEstimate;
    expect(en[expiredWording(past) as keyof typeof en]).toBe("This Mietspiegel has expired.");
    expect(expiredWording(estimate())).toBeNull();
  });

  it("has nothing to compare for the town's own index", () => {
    expect(rentLevelWording({ borrowed: false, city: "Testhausen", rentLevel: null })).toBeNull();
  });

  it("warns that lower rents make the figure too high, and higher ones too low", () => {
    expect(rentLevelWording({ ...borrowed, rentLevel: level(-24, true) })).toEqual({ key: "rentIndex.level.lower", params: { percent: 24, city: "Testhausen" } });
    expect(rentLevelWording({ ...borrowed, rentLevel: level(15, true) })).toEqual({ key: "rentIndex.level.higher", params: { percent: 15, city: "Testhausen" } });
  });

  it("says similar without a warning, and that there was no comparison", () => {
    expect(rentLevelWording({ ...borrowed, rentLevel: level(-4, false) })).toEqual({ key: "rentIndex.level.similar" });
    expect(rentLevelWording({ ...borrowed, rentLevel: null })).toEqual({ key: "rentIndex.level.unknown" });
  });
});

describe("a home out of range", () => {
  it("is too small or too large, and neither at the edges or without an area", () => {
    expect([20, 25, 160, 161, null].map((area) => outOfRange(testhausen, area))).toEqual(["tooSmall", null, null, "tooLarge", null]);
  });
});
