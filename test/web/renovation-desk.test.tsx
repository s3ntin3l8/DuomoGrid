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
  const listing = { ...LISTING, ...extra };
  return {
    renovationEur: works,
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, assumptions, { nowYear: 2026, worksEur: works }),
    analysisInputs: full ? { listing, market: { nowYear: 2026, worksEur: works } } : null,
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
let works: number | null;
let detailFails: boolean;
let saved: Assumptions;
let extra: Partial<ListingInput>;
/** What the next requests answer with a 500, by method and path. */
let failing: string[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });

beforeEach(async () => {
  detailFails = false;
  saved = SAVED;
  extra = {};
  failing = [];
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  puts = [];
  patches = [];
  works = null;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const request = `${init?.method ?? "GET"} ${path}`;
    if (failing.includes(request)) return new Response("{}", { status: 500 });
    if (path === "/listings/a" && detailFails) return new Response("{}", { status: 500 });
    if (init?.method === "PUT" && path === "/assumptions") {
      saved = JSON.parse(String(init.body)) as Assumptions;
      puts.push(saved);
    }
    if (init?.method === "PATCH" && path === "/listings/a") {
      const body = JSON.parse(String(init.body)) as { renovationEur: number | null };
      patches.push(body);
      works = body.renovationEur;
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

/** Opens the desk again, after a test changed what the server answers. */
async function remount() {
  act(() => root.unmount());
  host.remove();
  await mount();
}

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const panel = () => host.querySelector('[role="tabpanel"][data-state="active"]')!;
const field = () => [...panel().querySelectorAll("label")].find((found) => found.textContent === "Renovation budget in EUR")!.control as HTMLInputElement;
const buying = () => panel().querySelector(".calc-buying")!.textContent!;
const band = () => panel().querySelector(".calc-band")!.textContent!;
async function enter(value: string) {
  await run(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), value);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await run(() => void field().dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
}

describe("the renovation budget on the Costs tab", () => {
  it("saves the typed amount, and shows it in the cost breakdown and the total", async () => {
    expect(buying()).not.toContain("Renovation budget");
    const before = band();
    await enter("80,000");
    expect(patches).toEqual([{ renovationEur: 80000 }]);
    expect(buying()).toContain("Renovation budget");
    expect(buying()).toContain("€80,000");
    expect(band()).not.toBe(before);
    expect(panel().textContent).toContain("money that does not come back");
  });

  it("clears it with an empty field", async () => {
    works = 80000;
    await remount();
    expect(field().value).toBe("€80,000");
    await enter("");
    expect(patches).toEqual([{ renovationEur: null }]);
    expect(buying()).not.toContain("Renovation budget");
  });

  it("sends nothing that is not an amount", async () => {
    await enter("a lot");
    expect(patches).toEqual([]);
    expect(field().getAttribute("aria-invalid")).toBe("true");
  });
});
