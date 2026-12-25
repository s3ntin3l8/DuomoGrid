import { describe, expect, it } from "vitest";
import { areaRent, parseCensusRents, toLaea } from "../../../src/domain/valuation/census-rent.js";
import {
  ownRentIndex,
  parseRentIndex,
  rentFromIndex,
  rentIndexEstimate,
  rentLevelBetween,
  type RentHome,
  type RentIndex,
} from "../../../src/domain/valuation/rent-index.js";
import { testhausen } from "../../fixtures/rent-index.js";

const house: RentHome = { livingAreaM2: 95, yearBuilt: 1995, propertyType: "house" };
const today = "2026-06-01";
const rent = (home: Partial<RentHome> = {}, chosen: string[] = [], index = testhausen) => rentFromIndex(index, { ...house, ...home }, chosen, today);
const errorOf = (patch: object) => {
  const result = parseRentIndex({ ...testhausen, ...patch });
  return result.ok ? null : result.error;
};

describe("rentFromIndex", () => {
  it("adds the percentages up before applying them", () => {
    expect(rent({}, ["good"])).toMatchObject({
      value: 9.76,
      baseEurPerM2: 8,
      totalPercent: 22,
      percentages: [
        { label: "1990 to 1999", percent: 10 },
        { label: "House", percent: 5 },
        { label: "Good location", percent: 7 },
      ],
      assumed: [{ key: "lift" }],
      ignored: [],
      expired: false,
      spread: null,
    });
    expect(rent()).toMatchObject({ value: 9.2, assumed: [{ key: "location" }, { key: "lift" }] });
  });

  it("covers the area limits and never extrapolates", () => {
    expect(rent({ livingAreaM2: 25 })).toMatchObject({ baseEurPerM2: 9 });
    expect(rent({ livingAreaM2: 160 })).toMatchObject({ baseEurPerM2: 7 });
    expect(rent({ livingAreaM2: 99.99 })).toMatchObject({ baseEurPerM2: 8 });
    expect(rent({ livingAreaM2: 100 })).toMatchObject({ baseEurPerM2: 7 });
    for (const livingAreaM2 of [24.9, 160.1]) {
      expect(rent({ livingAreaM2 })).toMatchObject({ value: null, reason: expect.stringContaining("outside the 25 to 160") });
    }
    expect(rent({ livingAreaM2: null })).toMatchObject({ value: null });
    expect(rent({ propertyType: "multi" })).toMatchObject({ value: null, reason: expect.stringContaining("whole building") });
  });

  it("names the year when the base rent needs it", () => {
    const base = [
      { areaFrom: 25, areaTo: 160, yearTo: 1979, eurPerM2: 7 },
      { areaFrom: 25, areaTo: 160, yearFrom: 1980, yearTo: 2009, eurPerM2: 8 },
    ];
    const dated = { ...testhausen, base };
    expect(parseRentIndex(dated)).toMatchObject({ ok: true });
    expect(rent({ yearBuilt: null }, [], dated)).toMatchObject({ value: null, reason: expect.stringContaining("year built") });
    expect(rent({ yearBuilt: 1980 }, [], dated)).toMatchObject({ baseEurPerM2: 8 });
    expect(rent({ yearBuilt: 2010 }, [], dated)).toMatchObject({ value: null, reason: expect.stringContaining("2010") });
  });

  it("reports what it assumed or ignored", () => {
    // Without a year the age percentage cannot be known, even though the base rent can.
    expect(rent({ yearBuilt: null })).toMatchObject({ value: 8.4, assumed: [{ key: "age" }, { key: "location" }, { key: "lift" }] });
    expect(rent({}, ["gone", "nineties"])).toMatchObject({ value: 9.2, ignored: ["gone"] });
    expect(rent({ yearBuilt: 2005 }, ["nineties"])).toMatchObject({ value: 8.4, ignored: ["nineties"] });
    expect(rent({}, ["good", "simple"])).toMatchObject({ value: 9.2, ignored: ["good", "simple"] });
  });

  it("gives the spread and marks an expired index", () => {
    const old = { ...testhausen, validUntil: "2026-05-31", spread: { lowPercent: -10, highPercent: 20 } };
    expect(rent({}, [], old)).toMatchObject({ value: 9.2, expired: true, spread: { lowEurPerM2: 8.28, highEurPerM2: 11.04 } });
  });
});

describe("parseRentIndex", () => {
  const row = (areaFrom: number, areaTo: number, extra: object = {}) => ({ areaFrom, areaTo, eurPerM2: 8, ...extra });

  it("accepts the invented index", () => {
    expect(parseRentIndex(testhausen)).toEqual({ ok: true, index: testhausen });
  });

  it("names the place of an overlap or a gap", () => {
    expect(errorOf({ base: [row(25, 100), row(90, 160)] })).toBe("base[1]: overlaps base[0] for 90 to 100 m².");
    expect(errorOf({ base: [row(25, 90), row(100, 160)] })).toBe("base: gap: no row covers 90 to 100 m².");
    expect(errorOf({ base: [row(30, 160)] })).toBe("base: gap: no row covers 25 to 30 m².");
    expect(errorOf({ base: [row(25, 160, { yearTo: 1979 }), row(25, 160, { yearFrom: 1981 })] })).toContain("years 1980 to 1980");
    expect(errorOf({ base: [row(25, 90, { yearTo: 1979 }), row(90, 160)] })).toContain("gap: 90 to 160 m²");
  });

  it("refuses values out of range, duplicate and unknown keys, and too much", () => {
    expect(errorOf({ base: [{ ...row(25, 160), eurPerM2: 61 }] })).toContain("base[0].eurPerM2");
    const [age, type] = testhausen.groups;
    const option = (patch: object) => ({ groups: [{ ...type, options: [{ ...type.options[0], ...patch }] }] });
    expect(errorOf(option({ percent: 101 }))).toContain("groups[0].options[0].percent");
    expect(errorOf(option({ percent: -61 }))).toContain("percent");
    expect(errorOf(option({ bonus: 1 }))).toBe('groups[0].options[0]: unknown key "bonus".');
    expect(errorOf({ city: "x" })).toBe('rent index: unknown key "city".');
    expect(errorOf({ groups: [age, age] })).toBe('groups[1].key: duplicate key "age".');
    expect(errorOf({ groups: [age, { ...age, key: "other" }] })).toBe('groups[1].options[0].key: duplicate key "nineties".');
    expect(errorOf({ groups: [{ ...age, options: [age.options[0], { ...age.options[0], key: "again" }] }] })).toContain('overlaps "nineties"');
    expect(errorOf({ base: Array.from({ length: 1001 }, () => row(25, 160)) })).toContain("1 to 1000");
    expect(errorOf({ groups: Array.from({ length: 31 }, () => age) })).toContain("0 to 30");
    expect(errorOf({ groups: [{ ...age, options: Array.from({ length: 61 }, () => age.options[0]) }] })).toContain("1 to 60");
    expect(errorOf({ validFrom: "2025-02-30" })).toContain("validFrom");
  });
});

describe("which index applies", () => {
  const place = { city: "testhausen", state: "HE" as const, postalCode: null };
  const dated = (id: string, validFrom: string, validUntil: string): RentIndex => ({ ...testhausen, id, validFrom, validUntil });
  const old = dated("old", "2020-01-01", "2021-12-31");
  const current = dated("current", "2025-01-01", "2027-12-31");
  const next = dated("next", "2028-01-01", "2029-12-31");

  it("takes the one valid today, else the last expired, never a future one", () => {
    expect(ownRentIndex([old, next, current], place, today)?.id).toBe("current");
    expect(ownRentIndex([old, next], place, today)?.id).toBe("old");
    expect(ownRentIndex([next], place, today)).toBeNull();
    expect(ownRentIndex([current], { ...place, state: null }, today)).toBeNull();
    expect(ownRentIndex([current], { ...place, state: null, postalCode: "60000" }, today)?.id).toBe("current");
  });
});

describe("rent level", () => {
  const here = { latitude: 50.1, longitude: 8.6 };
  const there = { latitude: 50.3, longitude: 8.9 };
  const line = (point: typeof here, east: number, rent: number, flats: number) => {
    const { x, y } = toLaea(point.latitude, point.longitude);
    return `${(Math.floor(x / 1000) + east) * 1000};${Math.floor(y / 1000) * 1000};${rent};${flats};;;;;;;;`;
  };
  const table = (...lines: string[]) => parseCensusRents(["header", ...lines].join("\n"));
  const compare = (mine: number, flats = 100) => rentLevelBetween(table(line(here, 0, mine, flats), line(there, 1, 8.9, 100)), here, there);

  it("warns from 10 percent either way", () => {
    expect(compare(6.8)).toEqual({ herePerM2: 6.8, therePerM2: 8.9, differencePercent: -24, warning: true });
    expect(compare(8.1)).toMatchObject({ differencePercent: -9, warning: false });
    expect(compare(8.01)).toMatchObject({ differencePercent: -10, warning: true });
    expect(compare(9.79)).toMatchObject({ differencePercent: 10, warning: true });
  });

  it("weights the 3 × 3 cells by their flats, and leaves cells beyond them out", () => {
    const cells = table(line(here, -1, 5, 10), line(here, 1, 10, 90), line(here, 2, 50, 1000));
    expect(areaRent(cells, here)).toEqual({ eurPerM2: 9.5, flats: 100 });
  });

  it("is not compared without enough flats, a point, a centre or the table", () => {
    expect(compare(6.8, 99)).toBeNull();
    expect(rentLevelBetween(table(), here, there)).toBeNull();
    expect(rentLevelBetween(table(line(here, 0, 8, 100)), null, there)).toBeNull();
    expect(rentLevelBetween(table(line(here, 0, 8, 100)), here, null)).toBeNull();
    expect(rentLevelBetween(null, here, there)).toBeNull();
  });

  it("only warns: the borrowed rent is the same, and the listing's own town has no level", () => {
    const index = { ...testhausen, centre: there };
    const estimate = (city: string, mine: number) =>
      rentIndexEstimate({
        indexes: [index],
        place: { city, state: "HE", postalCode: null },
        home: house,
        choice: { id: index.id, options: ["good"] },
        point: here,
        censusTable: table(line(here, 0, mine, 100), line(there, 0, 8.9, 100)),
        now: new Date("2026-06-01T12:00:00Z"),
      });
    for (const mine of [6.8, 8.1, 8.9]) expect(estimate("Nebendorf", mine)).toMatchObject({ value: 9.76, borrowed: true });
    expect(estimate("Nebendorf", 6.8)?.rentLevel?.differencePercent).toBe(-24);
    expect(estimate("Testhausen", 6.8)).toMatchObject({ value: 9.76, borrowed: false, rentLevel: null });
  });
});
