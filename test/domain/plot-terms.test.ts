import { describe, expect, it } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { parseIngest } from "../../src/domain/ingest.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

function listing(extra: Record<string, unknown> = {}): ListingInput {
  const parsed = parseIngest({
    title: "Plot",
    offer: "buy",
    propertyType: "land",
    priceEur: 100000,
    plotAreaM2: 500,
    city: "Gersthofen",
    state: "BY",
    ...extra,
  });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.listing;
}

const terms = { applicationDeadline: "2027-02-15", buildingObligation: "Build within 5 years." };
const titles = (input: ListingInput, now: string) => analyze(input, DEFAULT_ASSUMPTIONS, { now }).flags.map((flag) => flag.title);
const deadlineFlags = (now: string) => titles(listing(terms), now).filter((title) => title.startsWith("Application"));

describe("a plot's deadline and duty to build", () => {
  it.each([
    ["31.02.2027"],
    ["2027-02-31"],
    ["15.02.2027"],
    ["n/a"],
    [""],
  ])("reads the deadline %j as null", (value) => {
    expect(listing({ applicationDeadline: value }).applicationDeadline).toBeNull();
  });

  it("caps the duty to build at 300 characters", () => {
    expect(listing({ buildingObligation: "a".repeat(400) }).buildingObligation).toHaveLength(300);
    expect(listing({ buildingObligation: null }).buildingObligation).toBeNull();
  });

  it.each([
    ["2027-01-24T12:00:00Z", []],
    ["2027-01-25T12:00:00Z", ["Application deadline in 21 days"]],
    ["2027-02-14T12:00:00Z", ["Application deadline in 1 day"]],
    ["2027-02-15T12:00:00Z", ["Application deadline in 0 days"]],
    ["2027-02-16T12:00:00Z", ["Application deadline has passed"]],
    // Already 16 February in Berlin, still the 15th in UTC.
    ["2027-02-15T23:30:00Z", ["Application deadline has passed"]],
    // Already 25 January in Berlin: 21 days, not 22.
    ["2027-01-24T23:30:00Z", ["Application deadline in 21 days"]],
  ])("at %s flags %j", (now, expected) => {
    expect(deadlineFlags(now)).toEqual(expected);
  });

  it("quotes the duty to build", () => {
    const flag = analyze(listing(terms), DEFAULT_ASSUMPTIONS).flags.find((item) => item.title === "Duty to build");
    expect(flag).toMatchObject({ severity: "info", detail: 'The seller states: "Build within 5 years."' });
  });

  it("flags a rental with neither", () => {
    const found = titles(listing({ ...terms, offer: "rent", propertyType: "apartment" }), "2027-02-01T00:00:00Z");
    expect(found.filter((title) => title.startsWith("Application") || title === "Duty to build")).toEqual([]);
  });

  it.each(["land", "house", "apartment"])("changes no score of a %s", (propertyType) => {
    for (const offer of ["buy", "rent"]) {
      const base = { offer, propertyType, livingAreaM2: 100, rooms: 4 };
      const now = "2027-02-01T00:00:00Z";
      const without = analyze(listing(base), DEFAULT_ASSUMPTIONS, { now });
      const withTerms = analyze(listing({ ...base, ...terms }), DEFAULT_ASSUMPTIONS, { now });
      expect([withTerms.score, withTerms.verdict, withTerms.subscores]).toEqual([without.score, without.verdict, without.subscores]);
    }
  });
});
