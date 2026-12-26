import { describe, expect, it } from "vitest";
import { cohortRows } from "../../src/domain/compare.js";
import { duplicateCandidates, duplicateReasons, sortedPair, type DuplicateRow } from "../../src/domain/duplicates.js";

const row = (id: string, over: Partial<DuplicateRow> = {}): DuplicateRow => ({
  id, offer: "buy", propertyType: "apartment", city: "Augsburg", postalCode: "86199", street: "Musterstraße 4",
  livingAreaM2: 100, plotAreaM2: null, rooms: 3, yearBuilt: 1998, priceEur: 300000, ...over,
});
const match = (over: Partial<DuplicateRow>, base: Partial<DuplicateRow> = {}) => duplicateReasons(row("a", base), row("b", over));

describe("duplicateReasons", () => {
  it("says why two rows may be one home", () => {
    expect(match({ priceEur: 303000 })).toEqual([
      "same town", "same area", "price 1 percent apart", "same number of rooms", "same year built", "same street and house number",
    ]);
  });

  it("needs the same offer and property type", () => {
    expect(match({ offer: "rent" })).toBeNull();
    expect(match({ propertyType: "house" })).toBeNull();
  });

  it("needs the same town or postal code", () => {
    expect(match({ city: "augsburg", postalCode: null })).not.toBeNull();
    expect(match({ city: "" })?.[0]).toBe("same postal code");
    expect(match({ city: "Friedberg", postalCode: "86316" })).toBeNull();
    expect(match({ city: "", postalCode: null }, { city: "", postalCode: null })).toBeNull();
  });

  it("takes the area up to 2 percent apart", () => {
    expect(match({ livingAreaM2: 102 })).not.toBeNull();
    expect(match({ livingAreaM2: 102.1 })).toBeNull();
    expect(match({ livingAreaM2: null })).toBeNull();
    expect(match({ livingAreaM2: null }, { livingAreaM2: null })).toBeNull();
  });

  it("compares the plot area of land", () => {
    const land = { propertyType: "land", livingAreaM2: null, plotAreaM2: 500 };
    expect(match({ ...land, plotAreaM2: 510 }, land)).toContain("plot area 2 percent apart");
    expect(match({ ...land, plotAreaM2: 511 }, land)).toBeNull();
    expect(match({ ...land, plotAreaM2: null }, land)).toBeNull();
  });

  it("takes the price up to 5 percent apart", () => {
    expect(match({ priceEur: 315000 })).not.toBeNull();
    expect(match({ priceEur: 315001 })).toBeNull();
    expect(match({ priceEur: null })).toBeNull();
    expect(match({ priceEur: null }, { priceEur: null })).toBeNull();
  });

  it("takes equal or unknown rooms, and never calls an unknown one equal", () => {
    expect(match({ rooms: 3.5 })).toBeNull();
    const unknown = match({ rooms: null });
    expect(unknown).not.toBeNull();
    expect(unknown).not.toContain("same number of rooms");
  });

  it("is ruled out by another year or another house number, known in both", () => {
    expect(match({ yearBuilt: 1999 })).toBeNull();
    expect(match({ yearBuilt: null })).not.toContain("same year built");
    expect(match({ street: "Musterstraße 6" })).toBeNull();
    expect(match({ street: "Musterstr. 4" })).toContain("same street and house number");
    expect(match({ street: null })).not.toBeNull();
    // Without a house number a street name contradicts nothing.
    expect(match({ street: "Anderer Weg" })).not.toBeNull();
  });
});

describe("duplicateCandidates", () => {
  const stored = (id: string, duplicateOf: string | null = null) => ({ ...row(id), duplicateOf });
  const ids = (subject: string, rows: ReturnType<typeof stored>[], dismissed: [string, string][] = []) =>
    duplicateCandidates(subject, rows, dismissed.map(([firstId, secondId]) => ({ firstId, secondId }))).map((found) => found.id);

  it("leaves out linked rows, and gives a linked row none", () => {
    const rows = [stored("a"), stored("b", "a"), stored("c")];
    expect(ids("a", rows)).toEqual(["c"]);
    expect(ids("c", rows)).toEqual(["a"]);
    expect(ids("b", rows)).toEqual([]);
  });

  it("remembers a dismissal in either direction, for the whole group", () => {
    const rows = [stored("a"), stored("b", "a"), stored("c")];
    expect(ids("c", rows, [["b", "c"]])).toEqual([]);
    expect(ids("a", rows, [["b", "c"]])).toEqual([]);
    expect(sortedPair("c", "a")).toEqual(["a", "c"]);
  });
});

describe("cohortRows", () => {
  const rows = [{ id: "a", duplicateOf: null }, { id: "b", duplicateOf: "a" }, { id: "c", duplicateOf: null }];
  const sample = (index: number) => cohortRows(rows[index]!, rows).map((found) => found.id);

  it("leaves linked rows out, and a main listing out of its linked row's sample", () => {
    expect(sample(0)).toEqual(["a", "c"]);
    expect(sample(1)).toEqual(["b", "c"]);
    expect(sample(2)).toEqual(["a", "c"]);
  });
});
