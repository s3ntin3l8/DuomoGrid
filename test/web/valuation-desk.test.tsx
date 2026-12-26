/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ListingPage, type ListingPageProps } from "../../web/src/listing/ListingPage";
import { pageProps } from "./listing-mount";
import type { DeskListing, Valuation } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { valuationOf, type ValuationContext, type ValuationSubject } from "../../src/domain/valuation/index.js";
import { parseValuation } from "../../src/domain/valuation/inputs.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

const house: ValuationSubject = {
  id: "l1", offer: "buy", propertyType: "house", city: "Musterstadt", priceEur: 600_000, livingAreaM2: 140,
  plotAreaM2: 500, yearBuilt: 2000, condoFeeEur: null, leasehold: false, approximate: false,
};

const complete = {
  landEurPerM2: 400, grossFloorAreaM2: 280, kind: "detached", storeys: 2, cellar: true, attic: "converted",
  standardLevel: 3, modernisationPoints: 4, rentEurPerM2: 11, comparableEurPerM2: 3000,
};

function estimate(subject: Partial<ValuationSubject> = {}, owner: object = complete, context: Partial<ValuationContext> = {}): Valuation | null {
  return valuationOf(
    { ...house, ...subject },
    {
      owner: parseValuation(JSON.stringify(owner)),
      published: null, constructionCostIndex: 170, rentIndex: null, censusRent: null, saleBand: null, rows: [],
      parkingEur: null, now: new Date("2026-10-01T00:00:00Z"), ...context,
    },
  ) as Valuation | null;
}

function rowOf(valuation: Valuation | null, over: object = {}): DeskListing {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 600_000,
    livingAreaM2: 140, plotAreaM2: 500, rooms: null, city: "Musterstadt", district: null, postalCode: null, state: "BY",
    propertyType: "house", features: [], snippet: "", leasehold: false, images: [], details: [], description: null, ...over,
  } as unknown as ListingInput;
  return {
    id: "l1", status: "open", notes: "", coverUrl: null, coverCopyPath: null, listing, valuation,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, districtSaleBand: null, observations: [], descriptionFindings: null,
    bodenrichtwert: null, bodenrichtwertService: null, updatedAt: "2026-10-01",
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  } as unknown as DeskListing;
}

let root: Root | undefined;
let host: HTMLElement;

function mount(row: DeskListing, props: Partial<ListingPageProps> = {}) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root!.render(<ListingPage {...pageProps(row)} tab="value" {...props} />));
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
});

const section = () => host.querySelector<HTMLElement>(".estimate");
const field = (name: string) => host.querySelector<HTMLInputElement>(`[name="valuation.${name}"]`)!;
const button = (text: string) => [...host.querySelectorAll("button")].find((item) => item.textContent === text)!;

function type(input: HTMLInputElement, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("estimated value", () => {
  it("is absent for a rental and a plot", () => {
    for (const over of [{ offer: "rent" as const }, { propertyType: "land" as const }]) {
      mount(rowOf(estimate(over), over));
      expect(section()).toBeNull();
      act(() => root!.unmount());
    }
  });

  it("shows the reason for a leasehold and no form", () => {
    mount(rowOf(estimate({ leasehold: true })));
    expect(section()!.textContent).toContain("No estimate for a leasehold");
    expect(section()!.querySelector("form")).toBeNull();
    expect(section()!.textContent).toContain("not an appraisal");
  });

  it("leads with the cost value, sets the asking price against it and shows every calculation", () => {
    const valuation = estimate()!;
    mount(rowOf(valuation));
    const text = section()!.textContent!;
    expect(valuation.lead).toBe("cost");
    expect(text).toContain("Leading method: Cost value");
    expect(text).toMatch(/Asking price is [\d.]+% (above|below) the estimate\./);
    expect(text).toContain("All methods:");
    for (const line of ["× market factor", "from tax law", "Property yield", "Sale price of similar homes", "yours", "published"]) {
      expect(text).toContain(line);
    }
  });

  it("reads a price inside a sale band as within it", () => {
    const saleBand = { name: "Musterkreis", stateName: "Bayern", year: 2024, band: "3000 bis unter 5000", kind: "apartment" as const, group: "apartment" as const };
    const valuation = estimate({ propertyType: "apartment", priceEur: 560_000 }, {}, { saleBand })!;
    mount(rowOf(valuation, { propertyType: "apartment", priceEur: 560_000 }));
    expect(section()!.textContent).toContain("within the estimated range");
    expect(section()!.textContent).not.toContain("0%");
  });

  it("opens the field a gap asks for, and links to the assumptions for the price index", () => {
    mount(rowOf(estimate({}, {}, { constructionCostIndex: null })));
    expect(section()!.querySelector("a")?.getAttribute("href")).toBe("#/assumptions/market");
    act(() => button("the gross floor area (Bruttogrundfläche)").click());
    expect(section()!.querySelector<HTMLDetailsElement>(".estimate-form")!.open).toBe(true);
    expect(document.activeElement).toBe(field("grossFloorAreaM2"));
  });

  it("asks the page for the Property tab when a fact of the listing is missing", () => {
    const onTab = vi.fn();
    mount(rowOf(estimate({ plotAreaM2: null }), { plotAreaM2: null }), { onTab });
    act(() => button("the plot area").click());
    expect(onTab).toHaveBeenCalledWith("property");
  });

  it("saves only the changed figures, with the share typed as a fraction", async () => {
    const onCorrect = vi.fn().mockResolvedValue(undefined);
    mount(rowOf(estimate()), { onCorrect });
    type(field("ownershipShare"), "225/1000");
    await act(async () => button("Save figures").click());
    expect(onCorrect).toHaveBeenCalledWith({ valuation: { ownershipShare: 0.225 } });
  });

  it("refuses an unusable figure before it is sent", () => {
    const onCorrect = vi.fn();
    mount(rowOf(estimate()), { onCorrect });
    type(field("standardLevel"), "9");
    act(() => button("Save figures").click());
    expect(onCorrect).not.toHaveBeenCalled();
    expect(field("standardLevel").getAttribute("aria-invalid")).toBe("true");
  });

  it("puts only the sum of the floor area helper into the field", () => {
    mount(rowOf(estimate()));
    const input = (label: string) =>
      [...host.querySelectorAll("label")].find((item) => item.textContent === label)!.parentElement!.querySelector("input")!;
    type(input("Level 1: outer length, m"), "10");
    type(input("Level 1: outer width, m"), "8");
    act(() => button("Use 80 m²").click());
    expect(field("grossFloorAreaM2").value).toBe("80");
  });

  it("labels every control", () => {
    mount(rowOf(estimate()));
    for (const control of section()!.querySelectorAll<HTMLInputElement>("input, select")) {
      expect(control.labels?.length, control.outerHTML).toBeGreaterThan(0);
    }
  });
});
