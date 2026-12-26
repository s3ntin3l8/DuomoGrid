/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { DeskListing, Place } from "../../web/src/api";
import {
  applyFilters,
  DEFAULT_FILTERS,
  loadFilters,
  placeSort,
  saveFilters,
  shownSort,
  type ListFilters,
} from "../../web/src/filters";

const work: Place = { id: "work", name: "Work", latitude: 51.3, longitude: 12.4 };

function row(id: string, score: number, placeDistances: DeskListing["placeDistances"]): DeskListing {
  return {
    id,
    status: "open",
    notes: "",
    listing: { title: id, offer: "buy", propertyType: "apartment", city: "Leipzig", district: null, postalCode: null, street: null },
    analysis: { score },
    placeDistances,
  } as unknown as DeskListing;
}

const at = (meters: number, placeId = "work") => [{ placeId, meters }];

// The scores run against the distances, so the two orders differ.
const rows = [
  row("far", 90, at(9000)),
  row("none", 80, null),
  row("near-b", 20, at(500)),
  row("other", 70, at(1, "school")),
  row("near-a", 10, at(500)),
];
const byWork: ListFilters = { ...DEFAULT_FILTERS, sort: placeSort("work") };
const ids = (filters: ListFilters, places: Place[]) => applyFilters(rows, filters, places).map((item) => item.id);

beforeEach(() => localStorage.clear());

describe("sort by the distance to a place", () => {
  it("is nearest first, unknown distances last, ties by id", () => {
    expect(ids(byWork, [work])).toEqual(["near-a", "near-b", "far", "none", "other"]);
  });

  it("falls back to the default order when the place is gone", () => {
    expect(shownSort(byWork.sort, [])).toBe("score");
    expect(ids(byWork, [])).toEqual(["far", "none", "other", "near-b", "near-a"]);
  });

  it("is kept on the device, also while the places are not read yet", () => {
    saveFilters(byWork);
    expect(loadFilters().sort).toBe("place:work");
    localStorage.setItem("duomo.filters", JSON.stringify({ sort: "place:" }));
    expect(loadFilters().sort).toBe("score");
  });
});
