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

// The analysis comes from the server's own `analyze`, so a renamed field cannot pass here.
function row(id: string, partial: Record<string, unknown>) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: null,
    livingAreaM2: null, plotAreaM2: null, rooms: null, city: "Leipzig", district: null, postalCode: "04177", state: "SN",
    propertyType: "apartment", yearBuilt: null, energyClass: null, energyKwh: null, energyCert: null, heating: null,
    condoFeeEur: null, coldRentEur: null, warmRentEur: null, depositEur: null, rentContract: null, commissionPercent: null,
    leasehold: false, groundRentEur: null, features: [], snippet: "", images: [], details: [],
    description: { object: "Words from the seller." },
    ...partial,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null,
    observations: [{ seenAt: "2026-01-01T00:00:00.000Z", priceEur: listing.priceEur }],
    descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 1, lastChangeAt: null, startedBasis: "saved" },
  };
}

const ROWS = [
  row("rent", { offer: "rent", priceEur: 780, coldRentEur: 780, warmRentEur: 960, depositEur: 2340, livingAreaM2: 61, rooms: 2 }),
  row("plot", { propertyType: "land", priceEur: 172000, plotAreaM2: 640, commissionPercent: 3.57, leasehold: true }),
  row("multi", { propertyType: "multi", priceEur: 1150000, livingAreaM2: 412, coldRentEur: 3890, yearBuilt: 1905 }),
];

// Facts read from the description are only in `analysisInputs`, which the analysis ran on.
function filled(id: string, partial: Record<string, unknown>, facts: Record<string, unknown>) {
  const base = row(id, partial);
  const listing = { ...base.listing, ...facts } as ListingInput;
  return { ...base, analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }), analysisInputs: { listing, market: {} } };
}

const HORIZON = {
  horizonYears: 15, unrecoverableBuyMonthlyEur: 910, averageRentMonthlyEur: 870, homeValueEur: 300000,
  remainingDebtEur: 120000, netWealthBuyEur: 180000, netWealthRentEur: 150000, buyAdvantageEur: 30000,
};

const SIMILAR = { saleCount: 3, medianEurPerM2: 3705, priceEur: 226000, monthlyEur: 1268, coldRentEur: 780, cashTiedUpEur: 85018 };

ROWS.push(
  filled("multi-text", { propertyType: "multi", priceEur: 900000, livingAreaM2: 300, coldRentEur: 3000 }, { condoFeeEur: 250, leasehold: true, groundRentEur: 90 }),
  filled("rent-text", { offer: "rent", livingAreaM2: 61 }, { coldRentEur: 690 }),
  filled("plot-text", { propertyType: "land", priceEur: 172000, plotAreaM2: 640 }, { leasehold: true, groundRentEur: 85 }),
  { ...row("plot-land", { propertyType: "land", priceEur: 9000, plotAreaM2: 640 }), bodenrichtwert: { status: "published", zone: "1", eurPerM2: 12.5, stichtag: null } } as never,
  { ...row("rent-buy", { offer: "rent", priceEur: 780, coldRentEur: 780, livingAreaM2: 61 }), rentComparison: { rentCount: 0, medianColdRentEur: null, horizon: HORIZON, similarHome: SIMILAR } } as never,
);

// A renovation budget, on the two kinds with their own cost blocks.
function budgeted(id: string, partial: Record<string, unknown>) {
  const base = row(id, partial);
  return { ...base, renovationEur: 40000, analysis: analyze(base.listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026, worksEur: 40000 }) };
}

ROWS.push(
  budgeted("plot-works", { propertyType: "land", priceEur: 172000, plotAreaM2: 640 }),
  budgeted("multi-works", { propertyType: "multi", priceEur: 900000, livingAreaM2: 300, coldRentEur: 3000 }),
);

let host: HTMLDivElement;
let root: Root;
let patches: { path: string; body: unknown }[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

const text = (selector: string) => host.querySelector(selector)?.textContent ?? "";
const ring = () => text(".lp-unscored");
const figures = () => new Map([...host.querySelectorAll(".lp-figure")].map((figure) => [figure.querySelector("dt")?.textContent, figure.querySelector("b")?.textContent]));
const tabs = () => [...host.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);
const statuses = () => [...host.querySelectorAll(".lp-status button")].map((found) => found.textContent);
const panel = () => text('[role="tabpanel"][data-state="active"]');
const headings = () => [...host.querySelectorAll('[role="tabpanel"][data-state="active"] h3')].map((heading) => heading.textContent);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  patches = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") patches.push({ path, body: JSON.parse(String(init.body)) });
    const found = ROWS.find((item) => path === `/listings/${item.id}`);
    const body = found ?? (path === "/listings" ? ROWS
      : path === "/assumptions" ? { assumptions: { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur: 1650 }, states: [], market: null, suggestions: null }
      : path === "/ai/settings" ? null
      : { mode: "token" });
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("a rental", () => {
  it("is not scored and shows the rent's figures, tabs and statuses", async () => {
    await mount("#/listing/rent");
    expect(ring()).toBe("Rentals are not scored");
    expect([...figures()]).toEqual([
      ["Cold rent", "€780"],
      ["Per m²", "€12.79 / m²"],
      ["Warm rent", "€960"],
      ["To move in", "€3,300"],
    ]);
    expect(tabs()).toContain("Landlord's text");
    expect(tabs()).not.toContain("Seller's text");
    expect(statuses()).toEqual(["Open", "Visit", "Applied", "Rented", "Pass"]);
  });

  it("sends the stored status offer for Applied", async () => {
    await mount("#/listing/rent");
    const applied = [...host.querySelectorAll<HTMLButtonElement>(".lp-status button")].find((found) => found.textContent === "Applied");
    await act(async () => {
      applied!.click();
      await settle();
    });
    expect(patches).toEqual([{ path: "/listings/rent", body: { status: "offer" } }]);
  });

  it("splits its Costs tab into each month and to move in, with nothing to compare", async () => {
    await mount("#/listing/rent/costs");
    expect(headings()).toEqual(["1 · Each month", "2 · To move in"]);
    expect(panel()).toContain("Service charges and heating");
    expect(panel()).toContain("€690 under the limit");
  });
});

describe("a plot", () => {
  it("is not scored and shows the land's figures and tab names, with no rooms line", async () => {
    await mount("#/listing/plot");
    expect(ring()).toBe("Plots are not scored");
    expect([...figures().keys()]).toEqual(["Price", "Per m² of land", "Buying costs", "Cash to close"]);
    expect(figures().get("Per m² of land")).toBe("€269");
    expect(tabs()).toContain("The plot");
    expect(tabs()).not.toContain("Property");
    expect(statuses()).toEqual(["Open", "Visit", "Offer", "Bought", "Pass"]);
    expect(text(".lp-header")).not.toContain("rooms");
    expect(text(".lp-card")).not.toContain("land value");
  });

  it("shows buying and financing the land, and what decides it", async () => {
    await mount("#/listing/plot/costs");
    expect(headings()).toEqual(["1 · Buying the land", "2 · Financing the land", "3 · Plot plus house", "What decides a plot", "Financing offers", "Renovation"]);
    expect(panel()).toContain("Leasehold");
    expect(panel()).not.toContain("Each month");
    expect(panel()).not.toContain("—");
  });

  it("has no energy block and no score bars", async () => {
    await mount("#/listing/plot/property");
    expect(headings()).toEqual(["Correct"]);
    expect(host.querySelector(".bars")).toBeNull();
  });
});

describe("a multi-family house", () => {
  it("shows the rent and yield among its figures", async () => {
    await mount("#/listing/multi");
    expect([...figures().keys()]).toEqual(["Price", "Per m²", "Rent coming in", "Your share each month", "Gross yield", "Net yield"]);
    expect(figures().get("Rent coming in")).toBe("€3,890");
    expect(figures().get("Gross yield")).toBe("4.1%");
    expect(host.querySelector(".ui-score-number")).not.toBeNull();
    expect(tabs()).toContain("Costs and return");
    expect(tabs()).not.toContain("Costs");
  });

  it("shows the four blocks of costs and return", async () => {
    await mount("#/listing/multi/costs");
    expect(headings()).toEqual(["1 · Buying costs", "2 · Financing", "3 · Running costs", "4 · What comes in and what goes out", "Financing offers", "Renovation"]);
    expect(panel()).toContain("From your own pocket");
    expect(panel()).toContain("Your share each month");
    expect(panel()).toContain("your limit €1,650");
    expect(panel()).toContain("Net yield");
  });
});

describe("a renovation budget", () => {
  it("is part of a plot's total", async () => {
    await mount("#/listing/plot-works/costs");
    expect(panel()).toContain("Land with buying costs and renovation");
    expect(panel()).toContain("€40,000");
  });

  it("is listed with a multi-family house's buying costs", async () => {
    await mount("#/listing/multi-works/costs");
    expect(panel()).toContain("Renovation budget");
    expect(panel()).toContain("€40,000");
  });
});

describe("figures from elsewhere in the response", () => {
  it("lists the fees read from a multi-family house's description", async () => {
    await mount("#/listing/multi-text/costs");
    expect(panel()).toContain("Condo fee€250");
    expect(panel()).toContain("Ground rent€90");
  });

  it("shows the cold rent read from a rental's description", async () => {
    await mount("#/listing/rent-text/costs");
    expect(text(".lp-card")).toContain("Cold rent€690");
    expect(panel()).toContain("Cold rent€690");
  });

  it("lists the ground rent read from a plot's description", async () => {
    await mount("#/listing/plot-text/costs");
    expect(panel()).toContain("Ground rent€85 / month");
  });

  it("keeps the decimals of a published land value", async () => {
    await mount("#/listing/plot-land");
    expect(text(".lp-card")).toContain("€12.5");
  });

  it("compares renting with buying when the response has a horizon", async () => {
    await mount("#/listing/rent-buy/costs");
    expect(headings()).toContain("3 · Rent this or buy something like it");
    expect(panel()).toContain("€1,268 / month");
  });
});
