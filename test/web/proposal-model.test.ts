import { describe, expect, it } from "vitest";
import type { DeskListing, ListingProposal } from "../../web/src/api";
import { together, undoBody } from "../../web/src/proposalModel";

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
