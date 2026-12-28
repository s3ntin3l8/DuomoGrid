/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type Assumptions, type ListingInput } from "../../src/domain/types.js";
import type { Assumptions as DeskAssumptions, DeskListing, FinancingOffer } from "../../web/src/api";
import { CostsTab } from "../../web/src/listing/CostsTab";
import type { OfferActions } from "../../web/src/listing/FinancingOffers";
import { offerActions } from "../../web/src/offerActions";
import type { Trial } from "../../web/src/whatIf";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SAVED: Assumptions = { ...DEFAULT_ASSUMPTIONS, secondLoanEur: 50000 };
const offer = (extra: Partial<FinancingOffer>): FinancingOffer => ({
  id: "o1", lender: "Musterbank", loanEur: 300000, interestPercent: 3.9, fixedYears: 15, repaymentPercent: 2,
  monthlyEur: 1500, validUntil: "2027-01-31", note: null, createdAt: "2026-12-01T10:00:00.000Z", computedMonthlyEur: 1475, ...extra,
});
const OFFERS = [offer({}), offer({ id: "o2", lender: "Broker", interestPercent: 3.5, monthlyEur: null, computedMonthlyEur: 1375 })];

function row(financingOffers: FinancingOffer[] | null): DeskListing {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 400000, livingAreaM2: 80,
    city: "Darmstadt", state: "HE", propertyType: "apartment", condoFeeEur: 300, snippet: "", features: [], images: [],
    details: [], description: null, leasehold: false,
  } as unknown as ListingInput;
  return {
    id: "a", listing, analysis: analyze(listing, SAVED, { nowYear: 2026 }), analysisInputs: { listing, market: { nowYear: 2026 } },
    renovationEur: null, heatingInCondoFee: null, financingOffers, financingOfferCount: financingOffers?.length ?? 0,
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

const run = (step: () => void) =>
  act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
const button = (name: string) => [...document.querySelectorAll("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent) === name)!;

const tried = vi.fn<(trial: Trial | null) => void>();

function Tab({ data, actions }: { data: DeskListing; actions: OfferActions }) {
  const [trial, setTrial] = useState<Trial | null>(null);
  return (
    <CostsTab
      row={data}
      assumptions={SAVED as unknown as DeskAssumptions}
      trial={trial}
      onTrial={(next) => {
        tried(next);
        setTrial(next);
      }}
      offers={actions}
    />
  );
}

const actions = () => ({ add: vi.fn(async () => {}), save: vi.fn(async () => {}), remove: vi.fn(async () => {}) });

beforeEach(() => {
  localStorage.clear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  tried.mockClear();
  vi.unstubAllGlobals();
});

describe("financing offers on the desk", () => {
  it("marks the cheaper monthly payment, worked out where the bank gave none", async () => {
    await run(() => root.render(<Tab data={row(OFFERS)} actions={actions()} />));
    const cheapest = host.querySelectorAll(".offers-cheapest");
    expect(cheapest).toHaveLength(1);
    expect(cheapest[0]!.textContent).toContain("Broker");
    expect(cheapest[0]!.textContent).toContain("calculated");
  });

  it("shows the valid-until day as written, also west of UTC", async () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    await run(() => root.render(<Tab data={row([offer({ validUntil: "2026-01-01" })])} actions={actions()} />));
    expect(host.textContent).toContain("1 Jan 2026");
    vi.unstubAllEnvs();
  });

  it("sets the trial to the offer's rate, repayment and loan", async () => {
    const data = row(OFFERS);
    await run(() => root.render(<Tab data={data} actions={actions()} />));
    await run(() => button("Try this offer: Broker").click());
    expect(tried).toHaveBeenLastCalledWith({
      equityEur: data.analysis.cashToCloseEur! - 300000,
      interestPercent: 3.5,
      repaymentPercent: 2,
      secondLoanOff: true,
    });
    expect(host.querySelector(".calc-trying")).not.toBeNull();
  });

  it("says what is wrong and sends nothing, then sends the figures with unknown ones as null", async () => {
    const writes = actions();
    await run(() => root.render(<Tab data={row([])} actions={writes} />));
    await run(() => button("Add an offer").click());
    const submit = () => run(() => host.querySelector("form.offers-form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await submit();
    expect(host.textContent).toContain("Enter who made the offer.");
    expect(writes.add).not.toHaveBeenCalled();

    const inputs = [...host.querySelectorAll<HTMLInputElement>("form.offers-form input")];
    for (const [at, value] of ["Bank", "250000", "3.6", "10", "2"].entries()) {
      await run(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(inputs[at], value);
        inputs[at]!.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    await submit();
    expect(writes.add).toHaveBeenCalledWith({
      lender: "Bank", loanEur: 250000, interestPercent: 3.6, fixedYears: 10, repaymentPercent: 2, monthlyEur: null, validUntil: null, note: null,
    });
    expect(host.querySelector("form.offers-form")).toBeNull();
  });

  it("puts each write's answer into the row, keeping the order", async () => {
    let held = row(OFFERS);
    const writes = offerActions("t", "a", (_id, change) => void (held = change(held)));
    const answer = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    const lenders = () => held.financingOffers!.map((item) => item.lender);

    answer(offer({ lender: "Renamed" }));
    await writes.save("o1", offer({}));
    expect(lenders()).toEqual(["Renamed", "Broker"]);
    answer(offer({ id: "o3", lender: "Third" }));
    await writes.add(offer({}));
    expect(lenders()).toEqual(["Renamed", "Broker", "Third"]);
    answer({ deleted: true });
    await writes.remove("o2");
    expect(lenders()).toEqual(["Renamed", "Third"]);
    expect(held.financingOfferCount).toBe(2);
  });
});
