import { describe, expect, it } from "vitest";
import { createDistrictBandMatcher, parseDistrictBands } from "../../src/domain/district-band.js";
import { districtSaleBandFor } from "../../src/services/district-band-file.js";

const TABLE = `
;Subkr_Name_kurz;BERJ;B_Land_Name;Abb_4_55;Abb_4_60;Abb_4_92;Abb_4_115;Abb_4_121
;Musterstadt;2024;Bayern;detached;terraced;apartment;small;large
;Leerstadt;2024;Bayern;detached;NA;apartment;;-
;Lochkreis;2024;Bayern;NA;terraced;apartment;small;large
`;

const match = createDistrictBandMatcher(parseDistrictBands(TABLE.trim()));
const query = { offer: "buy", city: "Musterstadt", district: null, state: "BY" };
const house = { ...query, propertyType: "house" };
const multi = { ...query, propertyType: "multi" };

describe("district sale band by group", () => {
  it.each([null, undefined, "detached" as const])("uses the detached band for a house of kind %s", (houseKind) => {
    expect(match({ ...house, houseKind })).toMatchObject({ band: "detached", kind: "house", group: "detached" });
  });

  it.each(["end" as const, "middle" as const])("uses the terraced band for an %s house", (houseKind) => {
    expect(match({ ...house, houseKind })).toMatchObject({ band: "terraced", kind: "house", group: "terraced" });
  });

  it.each([
    [3, "small", "smallMulti"],
    [6, "small", "smallMulti"],
    [7, "large", "largeMulti"],
    [20, "large", "largeMulti"],
  ])("gives a multi with %i homes the %s band", (homes, band, group) => {
    expect(match({ ...multi, homes })).toMatchObject({ band, kind: "multi", group });
  });

  it.each([null, undefined, 1, 2, 21])("gives a multi with %s homes no band", (homes) => {
    expect(match({ ...multi, homes })).toBeNull();
  });

  it("ignores the homes of a house and the house kind of an apartment", () => {
    expect(match({ ...house, homes: 4 })?.group).toBe("detached");
    expect(match({ ...query, propertyType: "apartment", houseKind: "middle", homes: 4 })?.group).toBe("apartment");
  });

  it("never falls back to another group when a cell is empty", () => {
    const empty = { city: "Leerstadt" };
    expect(match({ ...house, ...empty, houseKind: "middle" })).toBeNull();
    expect(match({ ...multi, ...empty, homes: 4 })).toBeNull();
    expect(match({ ...multi, ...empty, homes: 8 })).toBeNull();
    expect(match({ ...house, city: "Lochkreis" })).toBeNull();
  });

  it("keeps the old bands working for a table without the new columns", () => {
    const old = createDistrictBandMatcher(parseDistrictBands(";Subkr_Name_kurz;BERJ;B_Land_Name;Abb_4_55;Abb_4_92\n;Musterstadt;2024;Bayern;detached;apartment"));
    expect(old(house)?.band).toBe("detached");
    expect(old({ ...query, propertyType: "apartment" })?.band).toBe("apartment");
    expect(old({ ...house, houseKind: "middle" })).toBeNull();
    expect(old({ ...multi, homes: 4 })).toBeNull();
  });

  it("reads Leipzig 2024 from the committed table", () => {
    const leipzig = { offer: "buy", city: "Leipzig", district: null, state: "SN" };
    expect(districtSaleBandFor({ ...leipzig, propertyType: "house" })).toMatchObject({ year: 2024, band: "3000 bis unter 3500" });
    expect(districtSaleBandFor({ ...leipzig, propertyType: "house", houseKind: "middle" })?.band).toBe("2500 bis unter 3000");
    expect(districtSaleBandFor({ ...leipzig, propertyType: "multi", homes: 4 })?.band).toBe("1400 bis unter 1750");
    expect(districtSaleBandFor({ ...leipzig, propertyType: "multi", homes: 8 })?.group).toBe("largeMulti");
  });
});
