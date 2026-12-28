/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EveryTab } from "./listing-mount";
import type { DeskListing } from "../../web/src/api";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

// The analysis comes from the server's own `analyze`, so a renamed field cannot pass here.
function row(propertyType: ListingInput["propertyType"], coldRentEur: number | null, partial: Partial<ListingInput> = {}): DeskListing {
  const listing = {
    source: "immobilienscout24", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000,
    livingAreaM2: 140, plotAreaM2: null, rooms: null, city: "Darmstadt", district: null, postalCode: "64283", state: "HE",
    propertyType, yearBuilt: 1990, yearRefurbished: null, energyClass: "C", energyKwh: null, energyCert: null, heating: null,
    condoFeeEur: propertyType === "apartment" ? 300 : null, coldRentEur, warmRentEur: null, commissionPercent: null,
    features: [], snippet: "", leasehold: false, groundRentEur: null, images: [], details: [], description: null,
    ...partial,
  } as unknown as ListingInput;
  return {
    id: "l1", status: "open", notes: "", coverUrl: null, coverCopyPath: null, listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function costs(listing: DeskListing) {
  act(() =>
    root.render(
      <EveryTab row={listing} />,
    ),
  );
  const block = (title: string) => [...host.querySelectorAll("section")].find((s) => s.querySelector("h3")?.textContent === title);
  const lines = (title: string) =>
    new Map([...(block(title)?.querySelectorAll(".line") ?? [])].map((line) => [line.querySelector("dt")?.textContent, line.querySelector("dd")?.textContent]));
  const running = block("3 · Running costs");
  if (!running) throw new Error("no Running costs block");
  return {
    running: lines("3 · Running costs"),
    result: lines("4 · What comes in and what goes out"),
    text: host.textContent ?? "",
  };
}

const NOTE = "Heating is left out because tenants pay it. Vacancy is not counted, and part of the property tax and insurance can usually be passed on.";
const NO_RENT = "The exposé states no rent, so this is the cost of the whole building, not your own share.";

describe("costs and return of a multi-family house", () => {
  it("shows the whole building, the cold rent and the result after rent", () => {
    const { running, result, text } = costs(row("multi", 4000));
    expect(running.get("Whole building")).toBe("€1,810");
    expect(result.get("Cold rent")).toBe("+€4,000");
    expect(result.get("Left over")).toBe("€2,313");
    expect(running.has("Total")).toBe(false);
    expect(text).toContain(NOTE);
    expect(text).not.toContain(NO_RENT);
  });

  it("says why there is no result when the exposé states no rent", () => {
    const { running, result, text } = costs(row("multi", null));
    expect(running.has("Whole building")).toBe(true);
    expect(result.size).toBe(0);
    expect(text).toContain(NO_RENT);
    expect(text).not.toContain(NOTE);
  });

  it("labels a partial total and leaves out an unknown result", () => {
    const { running, result } = costs(row("multi", 4000, { state: null, postalCode: null }));
    expect(running.has("Whole building, known so far")).toBe(true);
    expect(result.has("Cold rent")).toBe(true);
    expect(result.has("Left over")).toBe(false);
    expect(result.has("From your own pocket")).toBe(false);
  });

  it("gives an apartment the calculator, without the building's lines", () => {
    const full = row("apartment", 4000);
    // The calculator needs the facts that only the detail response carries.
    full.analysisInputs = { listing: full.listing as unknown as NonNullable<DeskListing["analysisInputs"]>["listing"], market: {} };
    act(() => root.render(<EveryTab row={full} />));
    const text = host.textContent ?? "";
    expect(text).toContain("Each month, all in");
    expect(text).not.toContain("Whole building");
    expect(text).not.toContain("What comes in and what goes out");
    expect(text).not.toContain(NOTE);
    expect(text).not.toContain(NO_RENT);
  });
});
