import { describe, expect, it, vi } from "vitest";
import { censusRent, parseCensusRents, toLaea, type CensusRentHome } from "../../../src/domain/valuation/census-rent.js";
import { censusRentFor, loadCensusRents } from "../../../src/services/census-rent-file.js";

const marienplatz = { latitude: 48.1374, longitude: 11.5755 };
const home: CensusRentHome = { ...marienplatz, propertyType: "apartment", yearBuilt: null, livingAreaM2: null };

describe("census rents", () => {
  it("converts to EPSG:3035 as the example in the EPSG guidance", () => {
    const { x, y } = toLaea(50, 5);
    expect(Math.abs(x - 3962799.45)).toBeLessThan(1);
    expect(Math.abs(y - 2999718.85)).toBeLessThan(1);
  });

  it("finds Marienplatz in the committed table", () => {
    const { x, y } = toLaea(marienplatz.latitude, marienplatz.longitude);
    expect([Math.floor(x / 1000) * 1000 + 500, Math.floor(y / 1000) * 1000 + 500]).toEqual([4438500, 2781500]);
    expect(censusRentFor(home)).toEqual({ eurPerM2: 16.65, basis: "all", flats: 4729, cells: null });
  });

  it("uses the class of the home's year and area, else the cell's average", () => {
    // Invented figures in the cell of Marienplatz. There is no class for a new and large home.
    const table = parseCensusRents("header\n4438500;2781500;10;40;7;5;8;6;9;7;;\n");
    const rent = (yearBuilt: number | null, livingAreaM2: number | null, propertyType: CensusRentHome["propertyType"] = "apartment") =>
      censusRent(table, { ...home, yearBuilt, livingAreaM2, propertyType });
    expect(rent(1990, 65)).toEqual({ eurPerM2: 7, basis: "class", flats: 40, cells: 5 });
    expect(rent(1990, 65.5)).toMatchObject({ eurPerM2: 8, basis: "class", cells: 6 });
    expect(rent(1991, 40)).toMatchObject({ eurPerM2: 9, basis: "class", cells: 7 });
    for (const average of [rent(1991, 80), rent(null, 40), rent(1980, null), rent(1980, 300, "multi")]) {
      expect(average).toEqual({ eurPerM2: 10, basis: "all", flats: 40, cells: null });
    }
  });

  it("never takes a neighbouring cell", () => {
    const table = parseCensusRents("header\n4439500;2781500;10;40;;;;;;;;\n4438500;2782500;10;40;;;;;;;;\n");
    expect(censusRent(table, home)).toBeNull();
  });

  it("gives nothing and warns once without the file", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(loadCensusRents("/nonexistent/rents.csv.gz").size).toBe(0);
    expect(loadCensusRents("/nonexistent/rents.csv.gz").size).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
