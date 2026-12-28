/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";
import type { Assumptions as DeskAssumptions, DeskListing, MarketSnapshot, Suggestions } from "../../web/src/api";
import { AssumptionsForm } from "../../web/src/Assumptions";
import { Costs } from "../../web/src/listing/Costs";
import { MultiCosts, PlotCosts } from "../../web/src/listing/KindCosts";
import { PrintSummary } from "../../web/src/listing/PrintSummary";
import { loanParts } from "../../web/src/listing/secondLoan";
import { ListingPage } from "../../web/src/listing/ListingPage";
import { trialAssumptions } from "../../web/src/whatIf";
import { pageProps } from "./listing-mount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAVED: Assumptions = { ...DEFAULT_ASSUMPTIONS, secondLoanEur: 100000, secondLoanLabel: "KfW 300" };

function row(extra: Partial<ListingInput> = {}, assumptions: Assumptions = SAVED): DeskListing {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 400000, livingAreaM2: 80,
    city: "Darmstadt", state: "HE", propertyType: "apartment", condoFeeEur: 300, snippet: "", features: [], images: [],
    details: [], description: null, leasehold: false, ...extra,
  } as unknown as ListingInput;
  return {
    id: "a", status: "open", notes: "", coverUrl: null, coverCopyPath: null, createdAt: "2026-11-07T10:00:00.000Z",
    updatedAt: "2026-11-07T10:00:00.000Z", listing, analysis: analyze(listing, assumptions, { nowYear: 2026 }),
    analysisInputs: { listing, market: { nowYear: 2026 } }, observations: [], reactions: [], events: [], attachments: [],
    comments: [], nextEvent: null, eventCount: 0, photoCount: 0, floorPlanCount: 0, attachmentCount: 0, commentCount: 0,
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null }, rentComparison: null, maxOffer: null,
    bodenrichtwert: null, districtSaleBand: null, descriptionFindings: null, valuation: null, travelTimes: null,
    placeDistances: [], nearby: null, offer: null, passReason: null,
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, daysOnMarket: 0 },
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (step: () => void) =>
  act(async () => {
    step();
    await settle();
  });
const render = (node: React.ReactNode) => run(() => root.render(node));
const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name);

beforeEach(() => {
  localStorage.clear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the two loans on the desk", () => {
  it("lists both, with a default name and a rate that has decimals", () => {
    const [main, second] = loanParts(row({}, { ...SAVED, secondLoanInterestPercent: 2.25, secondLoanLabel: null }).analysis);
    expect([main!.label, second!.label]).toEqual(["Main loan", "Second loan"]);
    expect(second!.note).toContain("2.25");
    expect(loanParts(row({}, { ...SAVED, secondLoanEur: null }).analysis)).toEqual([]);
  });

  it("stands in the plain, plot, multi-family and printed tables", async () => {
    const tables = [
      <Costs key="plain" row={row()} />,
      <PlotCosts key="plot" row={row({ propertyType: "land", condoFeeEur: null, plotAreaM2: 600 })} assumptions={SAVED as unknown as DeskAssumptions} />,
      <MultiCosts key="multi" row={row({ propertyType: "multi" })} budget={null} secondLabel="KfW 300" />,
      <PrintSummary key="print" row={row()} assumptions={SAVED} trial={null} onDone={() => {}} />,
    ];
    for (const table of tables) {
      await render(table);
      const text = document.body.textContent;
      expect(text).toContain("Main loan");
      expect(text).toContain(table.key === "plain" ? "Second loan" : "KfW 300");
    }
    expect(document.body.textContent).toContain("Payment for both loans");
  });

  it("can be switched off for one listing, which the confirmation says", async () => {
    const data = row();
    await render(<ListingPage {...pageProps(data)} assumptions={SAVED as unknown as DeskAssumptions} onAssumptions={async () => {}} tab="costs" />);
    const financing = () => host.querySelector(".calc-financing")!.textContent;
    expect(financing()).toContain("Main loan");

    await run(() => button("Include KfW 300")!.click());
    expect(financing()).not.toContain("Main loan");
    expect(trialAssumptions(SAVED as unknown as DeskAssumptions, { secondLoanOff: true }).secondLoanEur).toBeNull();

    await run(() => button("Make these my assumptions")!.click());
    expect(document.body.textContent).toContain("The second loan is removed from your assumptions.");
  });

  it("has no switch where the listing needs no second loan", async () => {
    const assumptions: Assumptions = { ...SAVED, equityMode: "eur", equityEur: 1_000_000 };
    const data = row({}, assumptions);
    expect(data.analysis.secondLoan).toBeNull();
    const page = (
      <ListingPage {...pageProps(data)} assumptions={assumptions as unknown as DeskAssumptions} onAssumptions={async () => {}} tab="costs" />
    );
    await render(page);
    expect(button("Include KfW 300")).toBeUndefined();
  });

  it("is edited on the assumptions page", async () => {
    const onSave = vi.fn(async () => {});
    const market = { rates: null, energy: null, oil: null, fetchedAt: "2026-12-20T10:00:00.000Z", note: null } as MarketSnapshot;
    const suggestions = { interest: null, notary: null, register: null, commission: null } as unknown as Suggestions;
    await render(
      <AssumptionsForm initial={SAVED as unknown as DeskAssumptions} states={[]} market={market} suggestions={suggestions} onSave={onSave} onRefresh={async () => {}} />,
    );
    const group = () => host.querySelector(".second-loan")!;
    const input = (label: string) => [...group().querySelectorAll("label")].find((item) => item.textContent!.startsWith(label))!.querySelector("input")!;
    const type = (label: string, value: string) =>
      run(() => {
        input(label).focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(label), value);
        input(label).dispatchEvent(new Event("input", { bubbles: true }));
      });
    const leave = (label: string) => run(() => input(label).blur());
    const saved = (values: Partial<Assumptions>) => expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining(values), expect.anything());

    for (const [label, value, key] of [
      ["Amount", "50000", "secondLoanEur"],
      ["Interest rate", "1.5", "secondLoanInterestPercent"],
      ["Term", "15", "secondLoanTermYears"],
    ] as const) {
      await type(label, value);
      await leave(label);
      saved({ [key]: Number(value) });
    }

    await type("Label", "  Family  ");
    await run(() => void input("Label").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    saved({ secondLoanLabel: "Family" });

    await type("Label", " ");
    await leave("Label");
    saved({ secondLoanLabel: null });

    // Leaving without typing, or typing the saved name, saves nothing.
    const calls = onSave.mock.calls.length;
    await run(() => input("Label").focus());
    await leave("Label");
    await type("Label", "");
    await leave("Label");
    expect(onSave).toHaveBeenCalledTimes(calls);
  });
});
