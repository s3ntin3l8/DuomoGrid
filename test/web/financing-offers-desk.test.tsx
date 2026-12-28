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
import { FinancingOffers, type OfferActions } from "../../web/src/listing/FinancingOffers";
import { offerActions } from "../../web/src/offerActions";
import { Toaster } from "../../web/src/ui/Toast";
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
  it("leaves no placeholder section behind when the detail arrives after the tab is open", async () => {
    const light = { ...row(null), analysisInputs: null } as DeskListing;
    const patch = vi.fn(async () => {});
    const tab = (data: DeskListing) => <CostsTab row={data} assumptions={SAVED as unknown as DeskAssumptions} trial={null} onTrial={tried} onPatch={patch} />;
    await run(() => root.render(tab(light)));
    expect(host.querySelectorAll(".offers")).toHaveLength(1);
    await run(() => root.render(tab(row(OFFERS))));
    expect(host.querySelectorAll(".offers")).toHaveLength(1);
    expect(host.querySelector(".skeleton")).toBeNull();
  });

  it("marks the cheaper monthly payment, worked out where the bank gave none", async () => {
    await run(() => root.render(<Tab data={row(OFFERS)} actions={actions()} />));
    const cheapest = host.querySelectorAll(".offers-cheapest");
    expect(cheapest).toHaveLength(1);
    expect(cheapest[0]!.textContent).toContain("Broker");
    expect(cheapest[0]!.textContent).toContain("calculated");
  });

  it.each(["America/Los_Angeles", "Pacific/Auckland"])("shows the valid-until day as written in %s", async (zone) => {
    vi.stubEnv("TZ", zone);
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

const type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  run(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const form = () => host.querySelector<HTMLFormElement>("form.offers-form");
const inputs = () => [...form()!.querySelectorAll("input")];
const submitForm = () => run(() => form()!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("changing and deleting financing offers", () => {
  const render = (data: DeskListing, writes: OfferActions) =>
    run(() =>
      root.render(
        <>
          <Tab data={data} actions={writes} />
          <Toaster />
        </>,
      ),
    );

  it("fills the form with the stored offer and saves the change under its id", async () => {
    const writes = actions();
    await render(row([offer({ note: "Call first", interestPercent: 4 }), OFFERS[1]!]), writes);
    expect(host.textContent).toContain("Call first");
    await run(() => button("Edit the offer of Musterbank").click());
    expect(inputs().map((input) => input.value)).toEqual(["Musterbank", "300000", "4", "15", "2", "1500", "2027-01-31"]);
    await type(form()!.querySelector("textarea")!, "  Signed  ");
    await submitForm();
    expect(writes.save).toHaveBeenCalledWith("o1", expect.objectContaining({ note: "Signed", monthlyEur: 1500, validUntil: "2027-01-31" }));
    expect(writes.add).not.toHaveBeenCalled();
    expect(form()).toBeNull();

    await run(() => button("Edit the offer of Broker").click());
    expect(inputs()[5]!.value).toBe("");
  });

  it("names every figure that is out of range, and a half-typed date", async () => {
    const writes = actions();
    await render(row([]), writes);
    await run(() => button("Add an offer").click());
    for (const [at, value] of ["Bank", "0", "21", "1.5", "-1", "x"].entries()) await type(inputs()[at]!, value);
    Object.defineProperty(inputs()[6]!, "validity", { value: { badInput: true } });
    await submitForm();
    for (const text of ["Enter an amount above 0.", "Enter a percentage from 0 to 20.", "Enter whole years from 1 to 40.", "Complete the date or clear it."]) {
      expect(host.textContent).toContain(text);
    }
    expect(writes.add).not.toHaveBeenCalled();
  });

  it("keeps the form and says why when saving fails", async () => {
    const writes = actions();
    writes.save.mockRejectedValue(new Error("boom"));
    await render(row(OFFERS), writes);
    await run(() => button("Edit the offer of Musterbank").click());
    await submitForm();
    expect(form()!.querySelector('[role="alert"]')).not.toBeNull();
    await run(() => button("Cancel").click());
    expect(form()).toBeNull();
    expect(document.activeElement?.textContent).toBe("Add an offer");

    await run(() => button("Add an offer").click());
    await run(() => inputs()[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })));
    expect(form()).not.toBeNull();
    await run(() => inputs()[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(form()).toBeNull();
  });

  it("asks before deleting, and offers another try when that fails", async () => {
    const writes = actions();
    writes.remove.mockRejectedValueOnce(new Error("boom"));
    await render(row(OFFERS), writes);
    await run(() => button("Delete the offer of Broker").click());
    await run(() => button("Keep it").click());
    expect(writes.remove).not.toHaveBeenCalled();

    await run(() => button("Edit the offer of Broker").click());
    await run(() => button("Delete the offer of Broker").click());
    await run(() => button("Delete").click());
    expect(form()).not.toBeNull();
    await run(() => document.querySelector<HTMLButtonElement>(".ui-toast-action")!.click());
    expect(writes.remove).toHaveBeenCalledTimes(2);
    expect(writes.remove).toHaveBeenLastCalledWith("o2");
    expect(form()).toBeNull();
    expect(document.body.textContent).toContain("Offer deleted.");
  });

  it("leaves another offer's form open when one is deleted", async () => {
    await render(row(OFFERS), actions());
    await run(() => button("Edit the offer of Musterbank").click());
    await run(() => button("Delete the offer of Broker").click());
    await run(() => button("Delete").click());
    expect(form()).not.toBeNull();
  });
});

describe("the offers block without its controls", () => {
  it("waits for the offers, and shows them without buttons where nothing can be written or tried", async () => {
    await run(() => root.render(<FinancingOffers row={row(null)} actions={actions()} />));
    expect(host.querySelector("table")).toBeNull();
    expect(button("Add an offer")).toBeUndefined();

    await run(() => root.render(<FinancingOffers row={row([offer({ validUntil: null })])} />));
    expect(host.querySelectorAll("button")).toHaveLength(0);
    expect(host.querySelector(".offers-cheapest")).toBeNull();
    expect(host.textContent).toContain("—");
  });

  it("does not offer to try an offer that repays nothing", async () => {
    await run(() => root.render(<FinancingOffers row={row([offer({ repaymentPercent: 0 })])} onTry={vi.fn()} />));
    expect(button("Try this offer: Musterbank")).toBeUndefined();
  });

  it("leaves a second loan alone in the trial when none is assumed", async () => {
    const data = row(OFFERS);
    for (const secondLoanEur of [0, undefined]) {
      await run(() =>
        root.render(
          <CostsTab
            key={String(secondLoanEur)}
            row={data}
            assumptions={{ ...SAVED, secondLoanEur } as unknown as DeskAssumptions}
            trial={null}
            onTrial={tried}
            offers={actions()}
          />,
        ),
      );
      await run(() => button("Try this offer: Broker").click());
      expect(tried.mock.lastCall![0]).not.toHaveProperty("secondLoanOff");
    }
  });

  it("changes nothing for a row whose offers have not arrived", async () => {
    const held = row(null);
    let next: DeskListing | undefined;
    const writes = offerActions("t", "a", (_id, change) => void (next = change(held)));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(offer({})), { status: 200 })));
    await writes.add(offer({}));
    expect(next).toBe(held);
  });
});
