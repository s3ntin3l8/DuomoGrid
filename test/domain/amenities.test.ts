import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { AMENITY_CATEGORIES, overpassQuery, readOverpass } from "../../src/domain/amenities.js";
import { metresBetween } from "../../src/domain/distance.js";

const HOME = { latitude: 48, longitude: 11 };
const answer = JSON.parse(fs.readFileSync("test/fixtures/overpass.json", "utf8")) as unknown;

describe("places nearby", () => {
  it("measures the straight line", () => {
    // One degree of latitude on the mean sphere.
    expect(metresBetween(HOME, { latitude: 49, longitude: 11 })).toBeCloseTo(111_195, 0);
  });

  it("asks for every category around the point, with a timeout and centres", () => {
    const query = overpassQuery(HOME, 20);
    expect(query).toContain("[out:json][timeout:20];");
    expect(query).toContain('nwr["shop"="supermarket"](around:2000,48.000000,11.000000);');
    expect(query).toContain('nwr["railway"="station"](around:10000,48.000000,11.000000);');
    expect(query.endsWith("out center;")).toBe(true);
  });

  it("keeps the nearest three, and counts a place mapped twice once", () => {
    const places = readOverpass(answer, HOME);
    expect(places.supermarket.map((place) => place.name)).toEqual(["Invented Market", "Second", "Third"]);
    expect(places.supermarket[0]).toEqual({ name: "Invented Market", latitude: 48.001, longitude: 11, metres: 111 });
  });

  it("reads the centre of ways and relations and takes a name from either of two elements", () => {
    const places = readOverpass(answer, HOME);
    expect(places.school).toMatchObject([{ name: "Invented School", metres: 556 }]);
    expect(places.playground).toEqual([{ name: "Invented Playground", latitude: 48.002, longitude: 11, metres: 222 }]);
    expect(places.station).toMatchObject([{ name: "Invented Station" }]);
  });

  it("keeps a missing name as null and two unnamed nodes apart", () => {
    const node = (lat: number) => ({ type: "node", lat, lon: 11, tags: { leisure: "playground" } });
    expect(readOverpass({ elements: [node(48.001), node(48.0012)] }, HOME).playground).toMatchObject([{ name: null }, { name: null }]);
  });

  it("skips broken coordinates and centres outside the radius, leaving an empty list", () => {
    const places = readOverpass(answer, HOME);
    expect(places.bakery).toEqual([]);
    expect(places.kindergarten).toEqual([]);
    expect(Object.keys(places)).toEqual(AMENITY_CATEGORIES.map((category) => category.key));
  });

  it("throws on a remark and on anything that is not an answer", () => {
    expect(() => readOverpass({ elements: [], remark: "runtime error: Query timed out" }, HOME)).toThrow();
    expect(() => readOverpass({}, HOME)).toThrow();
    expect(() => readOverpass(null, HOME)).toThrow();
  });
});
