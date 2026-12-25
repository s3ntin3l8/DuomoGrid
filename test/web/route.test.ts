import { describe, expect, it } from "vitest";
import { formatRoute, parseRoute, type Route } from "../../web/src/route";

describe("desk addresses", () => {
  const routes: [string, Route][] = [
    ["#/", { screen: "shortlist" }],
    ["#/map", { screen: "map" }],
    ["#/listing/abc-1", { screen: "listing", id: "abc-1" }],
    ["#/listing/abc-1/costs", { screen: "listing", id: "abc-1", tab: "costs" }],
    ["#/listing/a%2Fb", { screen: "listing", id: "a/b" }],
    ["#/compare", { screen: "compare" }],
    ["#/assumptions", { screen: "assumptions" }],
    ["#/ask", { screen: "ask" }],
    ["#/settings", { screen: "settings" }],
    ["#/settings/people", { screen: "settings", section: "people" }],
  ];

  it.each(routes)("round-trips %s", (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
    expect(formatRoute(route)).toBe(hash);
    expect(parseRoute(formatRoute(route))).toEqual(route);
  });

  it.each(["", "#", "#/nowhere", "#compare", "#/compare/1", "#/map/", "#/listing", "#/listing/", "#/listing//costs", "#/listing/a/b/c", "#/listing/%E0%A4%A", "#/settings/a/b"])(
    "reads %j as the shortlist",
    (hash) => {
      expect(parseRoute(hash)).toEqual({ screen: "shortlist" });
    },
  );
});
