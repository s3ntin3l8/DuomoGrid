/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { DeskListing } from "../../web/src/api";
import {
  activeCount,
  applyFilters,
  clearFilters,
  DEFAULT_FILTERS,
  loadFilters,
  revealing,
  saveFilters,
  SORTS,
  townsOf,
  unknownCount,
  withOffer,
  type ListFilters,
  type Sort,
} from "../../web/src/filters";

type Over = {
  listing?: Partial<DeskListing["listing"]>;
  score?: number | null;
  perM2?: number | null;
  status?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
};

function row(id: string, over: Over = {}): DeskListing {
  return {
    id,
    status: over.status ?? "open",
    notes: over.notes ?? "",
    createdAt: over.createdAt ?? "2026-01-01T00:00:00.000Z",
    updatedAt: over.updatedAt ?? "2026-01-01T00:00:00.000Z",
    listing: {
      title: `Home ${id}`, offer: "buy", propertyType: "apartment", city: "Leipzig", district: null, postalCode: null, street: null,
      priceEur: 300000, livingAreaM2: 80, plotAreaM2: 500, rooms: 3, ...over.listing,
    },
    analysis: { score: over.score === undefined ? 50 : over.score, pricePerLivingM2: over.perM2 === undefined ? 3000 : over.perM2, rentPerM2: over.perM2 ?? null },
  } as unknown as DeskListing;
}

const filters = (over: Partial<ListFilters> = {}): ListFilters => ({ ...DEFAULT_FILTERS, status: "all", ...over });
const ids = (rows: DeskListing[], over: Partial<ListFilters> = {}) => applyFilters(rows, filters(over)).map((item) => item.id);
const sortedIds = (rows: DeskListing[], over: Partial<ListFilters> = {}) => ids(rows, over).sort();

beforeEach(() => localStorage.clear());

describe("search", () => {
  const rows = [
    row("a", { listing: { city: "Münster" } }),
    row("b", { listing: { city: "Muenster" } }),
    row("c", { listing: { title: "Altbau", district: "Gohlis", postalCode: "04155", street: "Lange Straße 3" }, notes: "Call Müller" }),
  ];

  it.each(["Münster", "munster", "muenster", "MÜNSTER"])("finds both spellings for %s", (search) => {
    expect(sortedIds(rows, { search })).toEqual(["a", "b"]);
  });

  it("needs every word, each in any field", () => {
    for (const search of ["altbau gohlis", "04155 strasse", "straße muller", "mueller"]) expect(ids(rows, { search })).toEqual(["c"]);
    expect(ids(rows, { search: "altbau münster" })).toEqual([]);
  });

  it("ignores blank input", () => {
    expect(ids(rows, { search: "   " })).toHaveLength(3);
  });
});

describe("filters", () => {
  const rows = [
    row("a", { listing: { propertyType: "house", city: "München", priceEur: 500000, livingAreaM2: 140, plotAreaM2: 600, rooms: 5 } }),
    row("b", { listing: { city: "Halle", priceEur: 200000, livingAreaM2: 60, plotAreaM2: null, rooms: 2 } }),
    row("r", { listing: { offer: "rent", priceEur: 900 } }),
    row("u", { status: "pass", listing: { priceEur: null, livingAreaM2: null, plotAreaM2: null, rooms: null } }),
  ];

  it("keeps one offer and one status", () => {
    expect(ids(rows, { offer: "rent" })).toEqual(["r"]);
    expect(ids(rows, { status: "pass" })).toEqual(["u"]);
  });

  it("takes several types and several towns, towns however they are spelled", () => {
    expect(sortedIds(rows, { types: ["house"] })).toEqual(["a"]);
    expect(sortedIds(rows, { types: ["house", "apartment"] })).toEqual(["a", "b", "r", "u"]);
    expect(sortedIds(rows, { towns: ["Muenchen", "Halle"] })).toEqual(["a", "b"]);
  });

  it.each([
    ["price", { offer: "buy" as const, price: { min: 300000, max: null } }, ["a"]],
    ["price", { offer: "buy" as const, price: { min: null, max: 300000 } }, ["b"]],
    ["price", { offer: "rent" as const, price: { min: 900, max: 900 } }, ["r"]],
    ["living", { living: { min: 100, max: null } }, ["a"]],
    ["living", { living: { min: null, max: 70 } }, ["b"]],
    ["plot", { plot: { min: 550, max: null } }, ["a"]],
    ["plot", { plot: { min: null, max: 550 } }, ["r"]],
    ["rooms", { rooms: { min: 3, max: null } }, ["a", "r"]],
    ["rooms", { rooms: { min: null, max: 2 } }, ["b"]],
  ])("bounds %s, both ends inclusive, and never matches an unknown value", (_name, over, expected) => {
    expect(sortedIds(rows, over)).toEqual(expected);
  });

  it("does not read an unknown value as 0", () => {
    for (const key of ["living", "plot", "rooms"] as const) expect(ids(rows, { [key]: { min: null, max: 100000 } })).not.toContain("u");
    expect(ids(rows, { offer: "buy", price: { min: 0, max: null } })).not.toContain("u");
  });

  it("counts what only an unknown value left out", () => {
    expect(unknownCount(rows, filters({ living: { min: 1, max: null } }))).toBe(1);
    expect(unknownCount(rows, filters({ plot: { min: 1, max: null } }))).toBe(2);
    // Another filter already leaves it out.
    expect(unknownCount(rows, filters({ plot: { min: 1, max: null }, towns: ["Halle"] }))).toBe(1);
    // A known value out of bounds is not "unknown".
    expect(unknownCount(rows, filters({ offer: "buy", price: { min: 1, max: null }, towns: ["München"] }))).toBe(0);
  });

  it("ignores a price bound while both offers show", () => {
    const over = filters({ price: { min: 100000, max: null } });
    expect(applyFilters(rows, over)).toHaveLength(4);
    expect(unknownCount(rows, over)).toBe(0);
    expect(activeCount(over)).toBe(0);
  });

  it("drops the price bounds when the offer changes", () => {
    const buy = filters({ offer: "buy", price: { min: 1, max: 2 } });
    expect(withOffer(buy, "buy")).toBe(buy);
    expect(withOffer(buy, "rent").price).toEqual({ min: null, max: null });
  });

  it("counts the active filters, and clearing keeps the status tab and the order", () => {
    const set = filters({ offer: "buy", search: "x", types: ["house"], towns: ["Halle"], price: { min: 1, max: 2 }, rooms: { min: 1, max: null }, sort: "area" });
    expect(activeCount(set)).toBe(6);
    expect(clearFilters(set)).toEqual({ ...DEFAULT_FILTERS, status: "all", sort: "area" });
  });

  it("offers the towns of the rows once each, and one chosen that no row has", () => {
    expect(townsOf([...rows, row("m", { listing: { city: "Muenchen" } })], ["Berlin"])).toEqual(["Berlin", "Halle", "Leipzig", "München"]);
  });

  it("widens only what hides a row", () => {
    const set = filters({ offer: "buy", status: "open", towns: ["Halle"] });
    expect(revealing(rows[1]!, set)).toBe(set);
    expect(revealing(rows[2]!, set)).toMatchObject({ offer: "all", status: "open", towns: [] });
    expect(revealing(rows[2]!, filters({ offer: "buy", search: "home" }))).toMatchObject({ offer: "all", search: "home" });
  });
});

describe("sort", () => {
  // "n" knows nothing but its id; "y" and "z" tie on everything.
  const base = { listing: { priceEur: 200, livingAreaM2: 50 }, score: 40, perM2: 4, createdAt: "2026-02-01", updatedAt: "2026-05-01" };
  const rows = [
    row("z", base),
    row("n", { listing: { priceEur: null, livingAreaM2: null }, score: null, perM2: null, createdAt: undefined, updatedAt: undefined }),
    row("h", { listing: { priceEur: 900, livingAreaM2: 90 }, score: 80, perM2: 9, createdAt: "2026-03-01", updatedAt: "2026-04-01" }),
    row("y", base),
  ];
  Object.assign(rows[1]!, { createdAt: null, updatedAt: null });

  it.each<[Sort, string[]]>([
    ["score", ["h", "y", "z", "n"]],
    ["saved", ["h", "y", "z", "n"]],
    ["updated", ["y", "z", "h", "n"]],
    ["priceUp", ["y", "z", "h", "n"]],
    ["priceDown", ["h", "y", "z", "n"]],
    ["perM2", ["y", "z", "h", "n"]],
    ["area", ["h", "y", "z", "n"]],
  ])("by %s, unknown last and ties by id", (sort, expected) => {
    expect(ids(rows, { sort })).toEqual(expected);
    expect(applyFilters([...rows].reverse(), filters({ sort })).map((item) => item.id)).toEqual(expected);
  });

  it("covers every order", () => expect(SORTS).toHaveLength(7));

  it("gives a plot no score and a rental its rent per m²", () => {
    const plot = row("a", { listing: { propertyType: "land" }, score: 90 });
    expect(ids([plot, row("b", { score: 10 })])).toEqual(["b", "a"]);
    const rent = row("r", { listing: { offer: "rent" }, perM2: 12 });
    expect(ids([rent, row("b", { perM2: 3000 })], { sort: "perM2" })).toEqual(["r", "b"]);
  });
});

describe("stored filters", () => {
  it("starts from the defaults", () => {
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
  });

  it("round-trips", () => {
    const set = filters({ offer: "buy", search: "x", types: ["house"], towns: ["Halle"], price: { min: 1, max: 2 }, sort: "saved" });
    saveFilters(set);
    expect(loadFilters()).toEqual(set);
  });

  it.each(["not json", "null", "7", "[1]"])("reads %s as the defaults", (stored) => {
    localStorage.setItem("duomo.filters", stored);
    expect(loadFilters()).toEqual(DEFAULT_FILTERS);
  });

  it("falls back field by field", () => {
    localStorage.setItem(
      "duomo.filters",
      JSON.stringify({ offer: "lease", status: "visit", search: 4, types: ["castle", "house"], towns: [1, "", "Halle"], living: { min: "9", max: 90 }, rooms: { min: -1 }, plot: 3, price: { min: 5 }, sort: "random" }),
    );
    expect(loadFilters()).toEqual({ ...DEFAULT_FILTERS, status: "visit", types: ["house"], towns: ["Halle"], living: { min: null, max: 90 } });
  });
});
