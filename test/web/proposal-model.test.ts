import { describe, expect, it } from "vitest";
import type { DeskListing, ListingProposal } from "../../web/src/api";
import { applyBody, canonical, needsDetail, nowOf, together, undoBody } from "../../web/src/proposalModel";

const field = (name: string, before: unknown, after: unknown) => ({ field: name, before, after, source: "description" as const, note: "" });

const proposal: ListingProposal = {
  id: "p1",
  listingId: "a",
  title: "Home a",
  fields: [field("latitude", 49.8, 49.9), field("rooms", 3, 4), field("longitude", 8.6, 8.7)],
  changes: { latitude: 49.9, longitude: 8.7, rooms: 4 },
};

const rowAt = (locationPrecision: "exact" | "approximate") =>
  ({ listing: { latitude: 49.8, longitude: 8.6, locationPrecision, rooms: 3 } }) as unknown as DeskListing;

describe("a proposed point", () => {
  it("checks latitude and longitude together, and every other field alone", () => {
    expect(together(proposal, "latitude")).toEqual(["latitude", "longitude"]);
    expect(together(proposal, "longitude")).toEqual(["latitude", "longitude"]);
    expect(together(proposal, "rooms")).toEqual(["rooms"]);
  });

  it("is put back when it was exact", () => {
    expect(undoBody(rowAt("exact"), proposal.fields)).toEqual({ latitude: 49.8, longitude: 8.6, rooms: 3 });
  });

  it("cannot be undone when it would turn an approximate point into an exact one", () => {
    expect(undoBody(rowAt("approximate"), proposal.fields)).toBeNull();
  });
});

const none = (name: string, before: unknown = null) => field(name, before, null);

describe("the value a listing holds now", () => {
  const unit = { label: "EG", areaM2: 60, coldRentEur: 500, vacant: false };
  const row = {
    status: "open",
    notes: "",
    offer: { eur: 100, madeOn: "2026-01-02", answer: "countered", counterEur: 120 },
    passReason: "price",
    renovationEur: 5000,
    offlineSince: "2026-01-01",
    units: [{ ...unit, origin: "user" }],
    descriptionFindings: { items: [] },
    listing: { latitude: null, rooms: 3 },
    valuation: { inputs: { landEurPerM2: { origin: "owner", value: 700 }, yieldPercent: { origin: "builtin", value: 4 } } },
  } as unknown as DeskListing;
  const bare = { listing: {} } as unknown as DeskListing;

  it.each([
    ["status", "open"],
    ["notes", ""],
    ["offerEur", 100],
    ["offerMadeOn", "2026-01-02"],
    ["offerAnswer", "countered"],
    ["counterEur", 120],
    ["passReason", "price"],
    ["renovationEur", 5000],
    ["plannedLivingAreaM2", null],
    ["offline", true],
    ["clearPoint", true],
    ["units", [unit]],
    ["rooms", 3],
    ["city", null],
    ["valuation.landEurPerM2", 700],
    ["valuation.yieldPercent", null],
    ["valuation.homes", null],
  ])("reads %s", (name, value) => {
    expect(nowOf(row, none(name))).toEqual(value);
  });

  it.each(["offerEur", "offerMadeOn", "offerAnswer", "counterEur"])("reads %s as empty without an offer", (name) => {
    expect(nowOf(bare, none(name))).toBeNull();
  });

  it("names the own figures of an estimate, also those the proposal expected", () => {
    expect(nowOf(row, none("valuation"))).toEqual({ landEurPerM2: 700 });
    expect(nowOf(row, none("valuation", { homes: 2 }))).toEqual({ landEurPerM2: 700 });
    expect(nowOf({ valuation: { inputs: {} } } as unknown as DeskListing, none("valuation"))).toBeNull();
  });

  it("does not know what only the detail response carries", () => {
    expect(nowOf(bare, none("valuation"))).toBeUndefined();
    expect(nowOf(bare, none("valuation.homes"))).toBeUndefined();
    expect(nowOf(bare, none("units"))).toBeUndefined();
    expect(nowOf({ descriptionFindings: {} } as unknown as DeskListing, none("units"))).toEqual([]);
  });

  it("needs the detail for units and estimate figures only", () => {
    const of = (name: string) => needsDetail({ ...proposal, fields: [none(name)] });
    expect(["units", "valuation", "valuation.homes", "rooms"].map(of)).toEqual([true, true, true, false]);
  });

  it("compares values whatever the order of their keys", () => {
    expect(canonical({ b: 1, a: [2] })).toBe(canonical({ a: [2], b: 1 }));
    expect(canonical("")).toBe(canonical(undefined));
  });
});

describe("the bodies of a proposal", () => {
  it("applies a point as two numbers and an estimate inside valuation", () => {
    const changes = { latitude: 1, longitude: 2, rooms: 4, valuation: { homes: 3, cellar: true } };
    const fields = [none("longitude"), none("rooms"), none("valuation.homes")];
    expect(applyBody({ ...proposal, changes }, fields)).toEqual({ latitude: 1, longitude: 2, rooms: 4, valuation: { homes: 3 } });
  });

  it("puts back a missing point by removing it", () => {
    const row = { listing: { latitude: null, longitude: null } } as unknown as DeskListing;
    expect(undoBody(row, [none("latitude", 1)])).toEqual({ clearPoint: true });
    expect(undoBody(rowAt("exact"), [none("clearPoint", false)])).toEqual({ latitude: 49.8, longitude: 8.6 });
  });

  it("puts back empty texts and lists, and falls back to what was expected", () => {
    const row = { listing: {}, notes: null, descriptionFindings: {}, units: null } as unknown as DeskListing;
    expect(undoBody(row, [none("city"), none("notes"), none("units"), none("valuation.homes", 2)])).toEqual({
      city: "",
      notes: "",
      units: [],
      valuation: { homes: 2 },
    });
    expect(undoBody({ listing: {} } as unknown as DeskListing, [none("units"), none("valuation", { homes: 2 })])).toEqual({ units: [], valuation: { homes: 2 } });
  });
});
