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
  city: "Darmstadt", state: "HE", propertyType: "apartment", condoFeeEur: 310, energyClass: "C", snippet: "",
  features: [], images: [], details: [], description: null, leasehold: false,
} as unknown as ListingInput;

const SAVED: Assumptions = { ...DEFAULT_ASSUMPTIONS, monthlyBudgetEur: 1650 };

function row(assumptions: Assumptions, full: boolean) {
  return {
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing: LISTING,
    analysis: analyze(LISTING, assumptions, { nowYear: 2026 }),
    analysisInputs: full ? { listing: LISTING, market: { nowYear: 2026 } } : null,
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, observations: [],
    descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  };
}

let host: HTMLDivElement;
let root: Root;
let puts: Assumptions[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  puts = [];
  let assumptions = SAVED;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (init?.method === "PUT" && path === "/assumptions") {
      assumptions = JSON.parse(String(init.body)) as Assumptions;
      puts.push(assumptions);
    }
    const body = path === "/listings" ? [row(assumptions, false)]
      : path === "/listings/a" ? row(assumptions, true)
      : path === "/assumptions" ? { assumptions, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null } }
      : path === "/ai/settings" ? null
      : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  window.history.replaceState(null, "", "#/listing/a/costs");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const panel = () => host.querySelector('[role="tabpanel"][data-state="active"]')!;
const slider = (index: number) => panel().querySelectorAll<HTMLInputElement>('input[type="range"]')[index]!;
const button = (label: string) => [...document.querySelectorAll("button")].find((found) => found.textContent === label);
const press = (label: string) => run(() => button(label)!.click());
const limit = () => panel().querySelector(".ui-limit-text")!.textContent!;
const line = (label: string) =>
  [...panel().querySelectorAll(".calc-financing .line")].find((found) => found.querySelector("dt")!.textContent!.startsWith(label))!.querySelector("dd")!.textContent;
const move = (index: number, value: string) =>
  run(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider(index), value);
    slider(index).dispatchEvent(new Event("input", { bubbles: true }));
  });
const figures = () => ({ loan: line("Loan"), payment: line("Loan payment"), limit: limit() });
const costsTab = () => host.querySelector('[role="tab"][aria-selected="true"]')!.textContent;

describe("the calculator", () => {
  it("shows the server's figures, with sliders that say their value", () => {
    expect(line("Loan payment")).toContain("€");
    expect(slider(0).getAttribute("aria-valuetext")).toContain("€");
    expect(slider(1).getAttribute("aria-valuetext")).toBe("3.6%");
    expect(button("Back to your assumptions")).toBeUndefined();
  });

  it("changes loan, payment and limit with the equity slider, and goes back", async () => {
    const before = figures();
    await move(0, "150000");
    const after = figures();
    expect(after.loan).not.toBe(before.loan);
    expect(after.payment).not.toBe(before.payment);
    expect(after.limit).not.toBe(before.limit);
    expect(slider(0).getAttribute("aria-valuetext")).toBe("€150,000");
    expect(costsTab()).toContain("Trying other numbers");

    await press("Back to your assumptions");
    expect(figures()).toEqual(before);
    expect(costsTab()).toBe("Costs");
    expect(puts).toEqual([]);
  });

  it("keeps a trial across a change of tab", async () => {
    await press("4%");
    const tried = figures();
    const tab = (name: string) =>
      run(() => {
        const found = [...host.querySelectorAll('[role="tab"]')].find((item) => item.textContent!.startsWith(name))!;
        found.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      });
    await tab("Overview");
    await tab("Costs");
    expect(figures()).toEqual(tried);
  });

  it("saves the figures only after a confirmation, once", async () => {
    await press("3%");
    const tried = figures();
    await press("Make these my assumptions");
    expect(document.body.textContent).toContain("This changes every listing");
    expect(puts).toEqual([]);

    await run(() => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((found) => found.textContent === "Make these my assumptions")!.click());
    expect(puts).toHaveLength(1);
    // Only the term moved: the equity stays a percentage.
    expect(puts[0]).toMatchObject({ equityMode: SAVED.equityMode, equityPercent: SAVED.equityPercent, interestPercent: SAVED.interestPercent });
    expect(puts[0]!.termYears).toBeLessThan(SAVED.termYears);
    expect(figures()).toEqual(tried);
    expect(button("Back to your assumptions")).toBeUndefined();
  });
});
