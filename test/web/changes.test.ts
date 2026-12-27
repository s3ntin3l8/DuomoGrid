/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { changesSince, readLastVisit, seenNow, writeLastVisit, type Model } from "../../web/src/changes";

const SINCE = { at: "2026-09-10T00:00:00.000Z", market: {} };

function row(id: string, prices: [string | null, number][], over: Record<string, unknown> = {}): DeskListing {
  return {
    id,
    createdAt: "2026-09-01T00:00:00.000Z",
    listing: { title: `Home ${id}`, priceEur: prices.at(-1)?.[1] ?? null },
    priceHistory: { points: prices.map(([at, priceEur]) => ({ at, priceEur, source: at ? "saved" : "portal" })) },
    ...over,
  } as unknown as DeskListing;
}

const model = (interest: number | null) =>
  ({
    assumptions: { interestPercent: 3.6, energyRates: { electric: 0.35, gas: 0.11, oil: 0.1 } },
    suggestions: { interest: interest == null ? null : { value: interest }, energy: { gas: { value: 0.11 } } },
  }) as unknown as Model;

beforeEach(() => localStorage.clear());

describe("changesSince", () => {
  it("reports a drop and a rise newer than since, newest first", () => {
    const rows = [
      row("a", [["2026-09-01T00:00:00.000Z", 299000], ["2026-09-12T00:00:00.000Z", 289000]]),
      row("b", [["2026-09-01T00:00:00.000Z", 490000], ["2026-09-15T00:00:00.000Z", 498000]]),
    ];
    expect(changesSince(rows, null, SINCE)).toEqual([
      { kind: "rise", id: "b", title: "Home b", amountEur: 8000, priceEur: 498000, at: "2026-09-15T00:00:00.000Z" },
      { kind: "drop", id: "a", title: "Home a", amountEur: 10000, priceEur: 289000, at: "2026-09-12T00:00:00.000Z" },
    ]);
  });

  it("leaves out an older observation, a single one and the undated portal step", () => {
    const rows = [
      row("old", [["2026-09-01T00:00:00.000Z", 299000], ["2026-09-05T00:00:00.000Z", 289000]]),
      row("one", [["2026-09-01T00:00:00.000Z", 299000]]),
      row("portal", [[null, 320000], ["2026-09-12T00:00:00.000Z", 299000]]),
    ];
    expect(changesSince(rows, null, SINCE)).toEqual([]);
  });

  it("reports a listing saved since then, also without a price", () => {
    const rows = [row("n", [], { createdAt: "2026-09-11T00:00:00.000Z" })];
    expect(changesSince(rows, null, SINCE)).toMatchObject([{ kind: "saved", id: "n", priceEur: null }]);
  });

  it("reports a listing taken offline since then, and not one taken offline before", () => {
    const rows = [
      row("new", [["2026-09-01T00:00:00.000Z", 299000]], { offlineSince: "2026-09-12T00:00:00.000Z" }),
      row("old", [["2026-09-01T00:00:00.000Z", 299000]], { offlineSince: "2026-09-05T00:00:00.000Z" }),
      row("there", [], { offlineSince: null }),
    ];
    expect(changesSince(rows, null, SINCE)).toEqual([
      { kind: "offline", id: "new", title: "Home new", priceEur: 299000, at: "2026-09-12T00:00:00.000Z" },
    ]);
  });

  it("reports a market figure that differs from the one in use and was not seen yet", () => {
    expect(changesSince([], model(3.52), SINCE)).toEqual([{ kind: "market", key: "interest", value: 3.52, inUse: 3.6 }]);
    expect(changesSince([], model(3.6), SINCE)).toEqual([]);
    const seen = seenNow(model(3.52), SINCE, new Date("2026-09-20T00:00:00.000Z"));
    expect(changesSince([], model(3.52), seen)).toEqual([]);
    expect(changesSince([], model(3.4), seen)).toHaveLength(1);
    // A read that failed forgets nothing.
    expect(seenNow(model(null), seen, new Date()).market.interest).toBe(3.52);
  });

  it("shows nothing on a first visit", () => {
    expect(readLastVisit()).toBeNull();
    expect(changesSince([row("a", [], { createdAt: "2026-09-11T00:00:00.000Z" })], model(3.52), readLastVisit())).toEqual([]);
  });

  it("reads a broken stored value as a first visit", () => {
    for (const broken of ["{", "null", "\"yesterday\"", "{\"at\":\"soon\"}", "{\"at\":5}"]) {
      localStorage.setItem("duomo.lastVisit", broken);
      expect(readLastVisit()).toBeNull();
    }
    writeLastVisit(SINCE);
    expect(readLastVisit()).toEqual(SINCE);
    localStorage.setItem("duomo.lastVisit", JSON.stringify({ at: SINCE.at }));
    expect(readLastVisit()).toEqual(SINCE);
  });
});
