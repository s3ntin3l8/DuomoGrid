/** Mounts a listing on the Value tab with an estimate the server code worked out, for the estimate's tests. */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { createRoot, type Root } from "react-dom/client";
import { afterEach } from "vitest";
import { ListingPage, type ListingPageProps } from "../../web/src/listing/ListingPage";
import { pageProps } from "./listing-mount";
import type { DeskListing, Valuation } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { valuationOf, type ValuationContext, type ValuationSubject } from "../../src/domain/valuation/index.js";
import { parseValuation } from "../../src/domain/valuation/inputs.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

export const house: ValuationSubject = {
  id: "l1", offer: "buy", propertyType: "house", city: "Musterstadt", priceEur: 600_000, livingAreaM2: 140,
  plotAreaM2: 500, yearBuilt: 2000, condoFeeEur: null, leasehold: false, approximate: false,
};

export const complete = {
  landEurPerM2: 400, grossFloorAreaM2: 280, kind: "detached", storeys: 2, cellar: true, attic: "converted",
  standardLevel: 3, modernisationPoints: 4, rentEurPerM2: 11, comparableEurPerM2: 3000,
};

export function estimate(subject: Partial<ValuationSubject> = {}, owner: object = complete, context: Partial<ValuationContext> = {}): Valuation | null {
  return valuationOf(
    { ...house, ...subject },
    {
      owner: parseValuation(JSON.stringify(owner)),
      published: null, constructionCostIndex: 170, rentIndex: null, censusRent: null, saleBand: null, rows: [],
      parkingEur: null, now: new Date("2026-10-01T00:00:00Z"), ...context,
    },
  ) as Valuation | null;
}

export function rowOf(valuation: Valuation | null, over: object = {}): DeskListing {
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

export let root: Root | undefined;
export let host: HTMLElement;

export function mount(row: DeskListing, props: Partial<ListingPageProps> = {}) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root!.render(<ListingPage {...pageProps(row)} tab="value" {...props} />));
  return host;
}

export function unmount() {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
}

afterEach(unmount);

export const section = () => host.querySelector<HTMLElement>(".estimate");
export const field = (name: string) => host.querySelector<HTMLInputElement>(`[name="valuation.${name}"]`)!;
export const button = (text: string) => [...host.querySelectorAll("button")].find((item) => item.textContent === text)!;

export function type(input: HTMLInputElement, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
