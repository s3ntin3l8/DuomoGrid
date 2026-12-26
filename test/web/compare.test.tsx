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

const ASSUMPTIONS: Assumptions = { ...DEFAULT_ASSUMPTIONS, equityMode: "eur", equityEur: 60000, monthlyBudgetEur: 1650 };

const PRICES: Record<string, number> = { a: 289000, b: 465000, c: 498000, d: 300000, e: 310000 };

function row(id: string, full: boolean) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: PRICES[id], livingAreaM2: 78,
    city: "Darmstadt", state: "HE", propertyType: "apartment", condoFeeEur: 310, energyClass: "C", snippet: "",
    features: [], images: [], details: [], description: null, leasehold: false,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", createdAt: "2026-01-01", listing,
    analysis: analyze(listing, ASSUMPTIONS, { nowYear: 2026 }),
    analysisInputs: full ? { listing, market: { nowYear: 2026 } } : null,
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, observations: [],
    descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  };
}

let host: HTMLDivElement;
let root: Root;
let writes: string[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });

const verdict = () => host.querySelector(".cmp-verdict")!.textContent!;
const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name)!;
const heads = () => [...host.querySelectorAll(".cmp-title")].map((item) => item.textContent);

/** The values of the row under this label, one per column. */
function values(label: string): string[] {
  const title = [...host.querySelectorAll(".cmp-table th")].find((item) => item.textContent === label);
  const line = title?.parentElement;
  const cells = line?.classList.contains("cmp-label") ? line.nextElementSibling : line;
  return [...(cells?.querySelectorAll("td") ?? [])].map((item) => item.textContent!);
}

beforeEach(async () => {
  writes = [];
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b", "c"]));
  // Wide, so the trial controls stand on the page rather than behind their chips.
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") writes.push(`${init.method} ${path}`);
    const one = /^\/listings\/(\w)$/.exec(path)?.[1];
    const body = path === "/listings" ? Object.keys(PRICES).map((id) => row(id, false))
      : one ? row(one, true)
      : path === "/assumptions" ? { assumptions: ASSUMPTIONS, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null } }
      : path === "/ai/settings" ? null
      : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  window.history.replaceState(null, "", "#/compare");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
  await run(() => {});
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the comparison", () => {
  it("tries another equity on every purchase column and the verdict, and saves nothing", async () => {
    const loans = values("Loan payment");
    const before = verdict();
    expect(before).toContain("€1,650 limit");

    const slider = host.querySelector<HTMLInputElement>('.cmp-try input[type="range"]')!;
    await run(() => slider.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })));

    const tried = values("Loan payment");
    expect(tried).toHaveLength(3);
    tried.forEach((loan, index) => expect(loan).not.toBe(loans[index]));
    expect(verdict()).not.toBe(before);
    expect(writes).toEqual([]);

    await run(() => button("Back to your assumptions").click());
    expect(values("Loan payment")).toEqual(loans);
    expect(verdict()).toBe(before);
  });

  it("updates the verdict when a column is removed", async () => {
    expect(verdict()).toContain("Home a");
    await run(() => host.querySelector<HTMLButtonElement>('[aria-label="Remove Home a from the comparison"]')!.click());
    expect(heads()).toEqual(["Home b", "Home c"]);
    expect(verdict()).not.toContain("Home a");
  });

  it("hides a row that is equal in every column when only differences show", async () => {
    expect(values("Condo fee")).toHaveLength(3);
    await run(() => button("Only show differences").click());
    expect(values("Condo fee")).toEqual([]);
    expect(values("Asking price")).toHaveLength(3);
  });

  it("adds a saved listing from the picker, up to four", async () => {
    await run(() => button("Add a listing").click());
    const picker = [...document.querySelectorAll<HTMLButtonElement>(".cmp-picker button")];
    expect(picker.map((item) => item.querySelector("strong")!.textContent)).toEqual(["Home d", "Home e"]);
    await run(() => picker[0]!.click());
    expect(heads()).toEqual(["Home a", "Home b", "Home c", "Home d"]);
    expect(button("Add a listing").disabled).toBe(true);
  });
});
