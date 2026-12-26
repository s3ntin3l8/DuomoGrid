import { describe, expect, it } from "vitest";
import { metresBetween } from "../../src/domain/distance.js";
import { normalizePlaces, parsePlaces, placeDistances } from "../../src/domain/places.js";

const marienplatz = { latitude: 48.1374, longitude: 11.5755 };
const augsburg = { latitude: 48.3654, longitude: 10.8855 };
const place = { id: "a", name: "Work", ...augsburg };

describe("places", () => {
  it("measures Marienplatz to Augsburg Hauptbahnhof as 57 km", () => {
    expect(Math.abs(metresBetween(marienplatz, augsburg) - 57_000)).toBeLessThan(1000);
    const [found] = placeDistances(marienplatz, [place])!;
    expect(found).toEqual({ placeId: "a", meters: Math.round(metresBetween(marienplatz, augsburg)) });
  });

  it("gives null without a point, not 0", () => {
    expect(placeDistances(null, [place])).toBeNull();
  });

  it("reads a stored list field by field and drops what is not a place", () => {
    const stored = [
      { ...place, extra: true },
      { ...place, id: "" },
      { ...place, name: "Again" },
      { ...place, id: "b", name: " " },
      { ...place, id: "c", latitude: 95 },
      { ...place, id: "d", latitude: 0, longitude: 0 },
      null,
      "nonsense",
    ];
    expect(normalizePlaces(stored)).toEqual([place]);
    expect(normalizePlaces({ places: [place] })).toEqual([]);
    expect(normalizePlaces(Array.from({ length: 12 }, (_, index) => ({ ...place, id: `p${index}` })))).toHaveLength(8);
  });

  it("gives a new entry an id and counts a name in characters", () => {
    const parsed = parsePlaces([{ name: ` ${"🏠".repeat(40)} `, ...augsburg }], () => "new");
    expect(parsed).toEqual({ places: [{ id: "new", name: "🏠".repeat(40), ...augsburg }] });
  });
});
