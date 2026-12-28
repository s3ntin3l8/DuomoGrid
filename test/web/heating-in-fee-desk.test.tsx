/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div className="fake-map" /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LISTING = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 289000, livingAreaM2: 78,
  city: "Darmstadt", state: "HE", propertyType: "apartment", condoFeeEur: 310, energyClass: "C", energyKwh: 100, snippet: "",
  features: [], images: [], details: [], description: null, leasehold: false,
} as unknown as ListingInput;

const SAVED: Assumptions = { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur: 1650 };

// A test may swap the listing for another kind of home before it mounts.
let listing: ListingInput;

function row(assumptions: Assumptions, full: boolean) {
  return {
    heatingInCondoFee: included,
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, assumptions, { nowYear: 2026, heatingInCondoFee: included }),
    analysisInputs: full ? { listing, market: { nowYear: 2026, heatingInCondoFee: included } } : null,
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, observations: [],
    descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  };
}

let host: HTMLDivElement;
let root: Root;
let puts: Assumptions[];
let patches: unknown[];
let included: boolean | null;
let saved: Assumptions;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });

beforeEach(async () => {
  saved = SAVED;
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  puts = [];
  patches = [];
  included = null;
  listing = LISTING;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (init?.method === "PUT" && path === "/assumptions") {
      saved = JSON.parse(String(init.body)) as Assumptions;
      puts.push(saved);
    }
    if (init?.method === "PATCH" && path === "/listings/a") {
      const body = JSON.parse(String(init.body)) as { heatingInCondoFee: boolean | null };
      patches.push(body);
      included = body.heatingInCondoFee;
    }
    const body = path === "/listings" ? [row(saved, false)]
      : path === "/listings/a" ? row(saved, true)
      : path === "/assumptions" ? { assumptions: saved, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null } }
      : path === "/ai/settings" ? null
      : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  await mount();
});

async function mount() {
  window.history.replaceState(null, "", "#/listing/a/costs");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
}

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const panel = () => host.querySelector('[role="tabpanel"][data-state="active"]')!;
const box = () => panel().querySelector<HTMLInputElement>(".calc-check input")!;
const running = () => panel().querySelector(".calc-running")!.textContent!;
const band = () => panel().querySelector(".calc-band")!.textContent!;

describe("heating in the condo fee on the Costs tab", () => {
  it("ticks, marks the heating line and lowers the month, and unticks again", async () => {
    expect(box().checked).toBe(false);
    expect(running()).not.toContain("included in the condo fee");
    const before = band();
    await run(() => box().click());
    expect(patches).toEqual([{ heatingInCondoFee: true }]);
    expect(box().checked).toBe(true);
    expect(running()).toContain("included in the condo fee");
    expect(running()).not.toContain("known so far");
    expect(band()).not.toBe(before);
    await run(() => box().click());
    expect(patches).toEqual([{ heatingInCondoFee: true }, { heatingInCondoFee: false }]);
    expect(band()).toBe(before);
  });

  it("has the checkbox for a multi-family house with a condo fee", async () => {
    act(() => root.unmount());
    host.remove();
    listing = { ...LISTING, propertyType: "multi" };
    await mount();
    await run(() => box().click());
    expect(patches).toEqual([{ heatingInCondoFee: true }]);
    expect(panel().textContent).toContain("included in the condo fee");
  });
});
