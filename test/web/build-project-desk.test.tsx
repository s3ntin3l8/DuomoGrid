/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { analyze } from "../../src/domain/analyze.js";
import { buildProject } from "../../src/domain/build-project.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div className="fake-map" /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PLOT = {
  source: "manual", sourceUrl: "", externalId: null, title: "Plot", offer: "buy", priceEur: 100000, plotAreaM2: 500, livingAreaM2: null,
  city: "Neenstetten", state: "BW", propertyType: "land", commissionPercent: 0, snippet: "",
  features: [], images: [], details: [], description: null, leasehold: false,
} as unknown as ListingInput;
const FIGURES: Assumptions = { ...DEFAULT_ASSUMPTIONS, equityMode: "eur", buildEurPerM2: 3000, buildExtraPercent: 20 };

let host: HTMLDivElement;
let root: Root;
let patches: unknown[];
let puts: Assumptions[];
let planned: number | null;
let works: number | null;
let saved: Assumptions;
let listing: ListingInput;

function row(full: boolean) {
  const market = { nowYear: 2026, worksEur: works };
  return {
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    renovationEur: works, plannedLivingAreaM2: planned,
    analysis: analyze(listing, saved, market),
    analysisInputs: full ? { listing, market } : null,
    buildProject: full ? buildProject(listing, planned, saved, market) : null,
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null, observations: [],
    descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  };
}

const run = (step: () => void) =>
  act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

async function mount(hash = "#/listing/a/costs") {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root.render(<App />));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  patches = [];
  puts = [];
  planned = null;
  works = null;
  saved = FIGURES;
  listing = PLOT;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (init?.method === "PUT" && path === "/assumptions") {
      saved = JSON.parse(String(init.body)) as Assumptions;
      puts.push(saved);
    }
    if (init?.method === "PATCH" && path === "/listings/a") {
      const body = JSON.parse(String(init.body)) as { plannedLivingAreaM2: number | null };
      patches.push(body);
      planned = body.plannedLivingAreaM2;
    }
    const body = path === "/listings" ? [row(false)]
      : path === "/listings/a" ? row(true)
      : path === "/assumptions" ? { assumptions: saved, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null } }
      : path === "/ai/settings" ? null
      : { mode: "token" };
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const section = () => host.querySelector(".calc-project")!;
const input = (label: string) => [...host.querySelectorAll("label")].find((found) => found.textContent === label)!.control as HTMLInputElement;
async function enter(label: string, value: string) {
  await run(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(label), value);
    input(label).dispatchEvent(new Event("input", { bubbles: true }));
  });
  await run(() => void input(label).dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
}
const AREA = "Planned living area in m²";

describe("plot plus house on a plot's Costs tab", () => {
  it("saves the planned area and shows the breakdown with its notes", async () => {
    await mount();
    expect(section().querySelector("dl")).toBeNull();
    expect(section().querySelector("a")).toBeNull();
    await enter(AREA, "140");
    expect(patches).toEqual([{ plannedLivingAreaM2: 140 }]);
    const text = section().textContent!;
    for (const part of ["€420,000", "€84,000", "transfer tax €5,000", "€611,000", "€511,000", "€2,323 / month"]) expect(text).toContain(part);
    expect(text).toContain("the tax office may tax both");
    expect(text).toContain("Interest during construction and rent paid meanwhile are not included");
    expect(text).not.toContain("renovation budget");
  });

  it("refuses 0 and clears with an empty field", async () => {
    planned = 140.5;
    await mount();
    expect(input(AREA).value).toBe("140.5");
    await enter(AREA, "0");
    expect(patches).toEqual([]);
    expect(input(AREA).getAttribute("aria-invalid")).toBe("true");
    await enter(AREA, "");
    expect(patches).toEqual([{ plannedLivingAreaM2: null }]);
    expect(section().querySelector("dl")).toBeNull();
  });

  it("links to the building figures in Settings when one is missing", async () => {
    planned = 140;
    saved = { ...FIGURES, buildExtraPercent: null };
    await mount();
    expect(section().querySelector("a")!.getAttribute("href")).toBe("#/assumptions/building");
    expect(section().querySelector("dl")).toBeNull();
  });

  it("says when the plot itself is not known well enough", async () => {
    planned = 140;
    listing = { ...PLOT, priceEur: null };
    await mount();
    expect(section().textContent).toContain("It needs the plot's price and state too.");
  });

  it("says that a renovation budget is left out", async () => {
    planned = 140;
    works = 40000;
    await mount();
    expect(section().textContent).toContain("€611,000");
    expect(section().textContent).toContain("The renovation budget is not part of this total.");
  });

  it("is not on a house", async () => {
    listing = { ...PLOT, propertyType: "house" };
    await mount();
    expect(section()).toBeNull();
  });
});

describe("the building figures in Settings", () => {
  it("open from the link with the price in focus, and save", async () => {
    saved = { ...FIGURES, buildEurPerM2: null, buildExtraPercent: null };
    await mount("#/assumptions/building");
    expect((document.activeElement as HTMLInputElement).name).toBe("buildEurPerM2");
    await enter("Building price, euro per m² of living area", "0");
    expect(puts).toEqual([]);
    await enter("Building price, euro per m² of living area", "3200");
    await enter("Ancillary building costs, % of the building cost", "0");
    expect(puts.at(-1)).toMatchObject({ buildEurPerM2: 3200, buildExtraPercent: 0 });
  });

  it("open when only the address changes while the form is shown", async () => {
    await mount("#/assumptions/market");
    const body = () => host.querySelector('input[name="buildEurPerM2"]')!.closest(".ui-disclosure-body")!;
    expect(body().hasAttribute("hidden")).toBe(true);
    await run(() => {
      window.history.replaceState(null, "", "#/assumptions/building");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(body().hasAttribute("hidden")).toBe(false);
    expect((document.activeElement as HTMLInputElement).name).toBe("buildEurPerM2");
  });
});
