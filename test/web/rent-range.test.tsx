/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div className="fake-map" /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(localRentRange: { lowEurPerM2: number; highEurPerM2: number } | null) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Rented home", offer: "rent", priceEur: 780, coldRentEur: 780,
    livingAreaM2: 61, plotAreaM2: null, rooms: 2, city: "Testhausen", district: null, postalCode: null, state: "HE",
    propertyType: "apartment", yearBuilt: 1995, energyClass: null, energyKwh: null, energyCert: null, heating: null,
    condoFeeEur: null, warmRentEur: null, depositEur: null, rentContract: null, commissionPercent: null,
    leasehold: false, groundRentEur: null, features: [], snippet: "", images: [], details: [], description: null,
  } as unknown as ListingInput;
  return {
    id: "rent", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, localRentRange,
    observations: [{ seenAt: "2026-01-01T00:00:00.000Z", priceEur: 780 }],
    descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 1, lastChangeAt: null, startedBasis: "saved" },
  };
}

let host: HTMLDivElement;
let root: Root;

async function mount(range: { lowEurPerM2: number; highEurPerM2: number } | null) {
  const found = row(range);
  vi.stubGlobal("fetch", async (path: string) => {
    const body = path === "/listings/rent" ? found : path === "/listings" ? [found]
      : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
      : path === "/ai/settings" ? null
      : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  window.history.replaceState(null, "", "#/listing/rent");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

const perM2Sub = () =>
  [...host.querySelectorAll(".lp-figure")].find((figure) => figure.querySelector("dt")?.textContent === "Per m²")?.querySelector(".lp-sub")?.textContent;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("a rental's verdict card", () => {
  it("shows the local comparative rent under the price per m²", async () => {
    await mount({ lowEurPerM2: 10.5, highEurPerM2: 13 });
    expect(perM2Sub()).toBe("local comparative rent 10.50 to 13.00");
  });

  it("shows the living area without a range", async () => {
    await mount(null);
    expect(perM2Sub()).toBe("61 m²");
  });
});
