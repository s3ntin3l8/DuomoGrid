/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Assumptions, DeskListing } from "../../web/src/api";
import { Money } from "../../web/src/assumptions/Money";
import { Costs } from "../../web/src/listing/Costs";
import { MultiCosts } from "../../web/src/listing/KindCosts";
import { VerdictCard } from "../../web/src/listing/VerdictCard";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = {
  offer: "buy", priceEur: 350000, livingAreaM2: 100, city: "Darmstadt", state: "HE", propertyType: "apartment",
  condoFeeEur: 300, energyClass: "C", title: "Home", snippet: "", features: [],
} as unknown as ListingInput;

const row = (money: Partial<Assumptions>) =>
  ({
    id: "a", status: "open", listing, analysis: analyze(listing, { ...DEFAULT_ASSUMPTIONS, ...money } as typeof DEFAULT_ASSUMPTIONS),
    reactions: [], nextEvent: null, districtSaleBand: null,
    priceHistory: { points: [], lastChangeAt: null },
  }) as unknown as DeskListing;

let root: Root;
let host: HTMLDivElement;

async function render(node: ReactNode) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(node));
}

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const card = (value: DeskListing) => <VerdictCard row={value} budgetEur={null} onStatus={vi.fn()} onQuestions={vi.fn()} onAsk={vi.fn()} />;

describe("income and savings in the desk", () => {
  it("suggests 35 percent of the income and sets the budget only on Use", async () => {
    const set = vi.fn();
    await render(<Money draft={{ ...DEFAULT_ASSUMPTIONS, netIncomeEurMonth: 6000 } as Assumptions} set={set} />);
    expect(host.textContent).toContain("35 % of your income is €2,100");
    expect(set).not.toHaveBeenCalled();
    await act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === "Use")!.click());
    expect(set).toHaveBeenCalledExactlyOnceWith("monthlyBudgetEur", 2100);
  });

  it("suggests nothing without an income", async () => {
    await render(<Money draft={DEFAULT_ASSUMPTIONS as Assumptions} set={vi.fn()} />);
    expect(host.textContent).not.toContain("of your income");
    expect(host.querySelector("button")).toBeNull();
  });

  it("shows the share and what is left only when they are set", async () => {
    const set = row({ netIncomeEurMonth: 5000, savingsEur: 100000 });
    await render(<>{card(set)}<Costs row={set} /></>);
    expect(host.textContent).toContain(`${Math.round(set.analysis.incomeSharePercent!)} % of your income`);
    expect(host.textContent).toContain("Left after the purchase");
    act(() => root.unmount());
    host.remove();
    await render(<>{card(row({}))}<Costs row={row({})} /></>);
    expect(host.textContent).not.toContain("of your income");
    expect(host.textContent).not.toContain("Left after the purchase");
  });

  it("says what is left under a multi-family house's cash to close", async () => {
    const house = row({ savingsEur: 100000 });
    await render(<MultiCosts row={{ ...house, listing: { ...listing, propertyType: "multi_family" } as DeskListing["listing"] }} budget={null} onPatch={vi.fn()} />);
    expect(host.textContent).toContain("Left after the purchase: ");
  });
});
