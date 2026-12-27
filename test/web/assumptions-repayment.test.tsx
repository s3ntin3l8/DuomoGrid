/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types";
import type { Assumptions, MarketSnapshot, Suggestions } from "../../web/src/api";
import { AssumptionsForm } from "../../web/src/Assumptions";
import { savedTermYears, termYearsToRepayment } from "../../web/src/whatIf";

const INITIAL = { ...(DEFAULT_ASSUMPTIONS as Assumptions), interestPercent: 3.6, termYears: 30, fixedYears: 10 };
const MARKET = { rates: null, energy: null, oil: null, fetchedAt: "2026-12-20T10:00:00.000Z", note: null } as MarketSnapshot;
const offer = { value: 4.5, detail: "", source: "Bundesbank", asOf: null, preliminary: false, lowPercent: null, highPercent: null };
const SUGGESTIONS = { interest: offer, notary: null, register: null, commission: null } as unknown as Suggestions;

let root: Root;
let host: HTMLDivElement;

async function render(initial: Assumptions = INITIAL) {
  const onSave = vi.fn(async () => {});
  await act(async () =>
    root.render(<AssumptionsForm initial={initial} states={[]} market={MARKET} suggestions={SUGGESTIONS} onSave={onSave} onRefresh={vi.fn(async () => {})} />),
  );
  return onSave;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const input = (label: string) =>
  [...host.querySelectorAll("label")].find((found) => found.textContent?.startsWith(label))!.querySelector("input")!;
const repayment = () => input("Repayment in the first year, percent");
const term = () => input("Term, years");

/** Focus a field, type when a figure is given, and leave it, which saves a change. */
async function leave(target: HTMLInputElement, value?: string) {
  await act(async () => target.focus());
  if (value != null) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, value);
      target.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  await act(async () => {
    target.blur();
    await settle();
  });
}

const sent = (values: Partial<Assumptions>) => [expect.objectContaining(values), expect.anything()] as const;

/** The term that keeps the initial repayment at another rate. */
const movedTerm = (interest: number) => savedTermYears(interest, termYearsToRepayment(INITIAL.interestPercent, INITIAL.termYears));

beforeEach(() => {
  localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the repayment in the first year", () => {
  it("is shown with two decimals, and saves the term it stands for", async () => {
    const onSave = await render();
    expect(repayment().value).toBe(termYearsToRepayment(3.6, 30).toFixed(2));

    await leave(repayment(), "2");

    expect(onSave).toHaveBeenLastCalledWith(...sent({ termYears: savedTermYears(3.6, 2), fixedYears: 10 }));
    expect(repayment().value).toBe("2.00");
    // What a listing's calculator opens with.
    expect(termYearsToRepayment(3.6, savedTermYears(3.6, 2)).toFixed(1)).toBe("2.0");
    expect(term().value).toBe(String(Math.round(savedTermYears(3.6, 2) * 10) / 10));
  });

  it("lowers a fixed period that is longer than the new term", async () => {
    const onSave = await render({ ...INITIAL, fixedYears: 20 });

    await leave(repayment(), "20");

    const years = savedTermYears(3.6, 20);
    expect(onSave).toHaveBeenLastCalledWith(...sent({ termYears: years, fixedYears: years }));
  });

  it("follows a typed term", async () => {
    await render();

    await leave(term(), "25");

    expect(repayment().value).toBe(termYearsToRepayment(3.6, 25).toFixed(2));
  });

  it("stays when the interest is typed, and the term moves in the same save", async () => {
    const onSave = await render();
    const before = repayment().value;

    await leave(input("Interest rate"), "4.5");

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenLastCalledWith(...sent({ interestPercent: 4.5, termYears: movedTerm(4.5) }));
    // The term is saved in whole months, so the second decimal may differ.
    expect(Number(repayment().value)).toBeCloseTo(Number(before), 1);
  });

  it("stays when the market's rate is taken", async () => {
    const onSave = await render();

    await act(async () => {
      [...host.querySelectorAll("button")].find((found) => found.textContent === "Use 4.50 %")!.click();
      await settle();
    });

    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ interestPercent: 4.5, interestProvenance: expect.objectContaining({ source: "market" }), termYears: movedTerm(4.5) }),
      { accept: ["interest"], pin: undefined },
    );
  });

  it("saves nothing when a rounded figure is left, or typed again as shown", async () => {
    const onSave = await render({ ...INITIAL, termYears: 31.42 });
    expect(term().value).toBe("31.4");

    await leave(term());
    await leave(term(), "31.4");
    await leave(repayment());
    await leave(repayment(), repayment().value);

    expect(onSave).not.toHaveBeenCalled();
  });

  it("refuses 0 and more than 20 with a message", async () => {
    const onSave = await render();

    for (const value of ["0", "20.5"]) {
      await leave(repayment(), value);
      expect(host.textContent).toContain("Enter a number above 0 and at most 20.");
    }
    expect(onSave).not.toHaveBeenCalled();
  });
});
