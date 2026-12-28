import { describe, expect, it } from "vitest";
import { computedMonthlyEur, readFinancingOffer } from "../../src/domain/financing-offer.js";

const offer = { lender: "Musterbank", loanEur: 300000, interestPercent: 3.6, fixedYears: 10, repaymentPercent: 2 };
const whole = (body: unknown) => readFinancingOffer(body, false);

describe("readFinancingOffer", () => {
  it("leaves unknown optional fields null, never 0", () => {
    expect(whole(offer)).toEqual({ ok: true, offer: { ...offer, monthlyEur: null, validUntil: null, note: null } });
    expect(whole({ ...offer, monthlyEur: null, validUntil: "", note: "  " })).toMatchObject({
      offer: { monthlyEur: null, validUntil: null, note: null },
    });
  });

  it("trims texts and accepts the limits", () => {
    const read = whole({ ...offer, lender: ` ${"a".repeat(80)} `, note: "n".repeat(500), interestPercent: 0, repaymentPercent: 20, fixedYears: 40 });
    expect(read).toMatchObject({ ok: true, offer: { lender: "a".repeat(80), interestPercent: 0, repaymentPercent: 20, fixedYears: 40 } });
    expect(whole({ ...offer, fixedYears: 1, validUntil: "2027-02-28" })).toMatchObject({ ok: true });
  });

  it.each([
    ["lender", ""],
    ["lender", "a".repeat(81)],
    ["lender", undefined],
    ["loanEur", 0],
    ["loanEur", -1],
    ["loanEur", "300000"],
    ["loanEur", Infinity],
    ["interestPercent", -0.1],
    ["interestPercent", 20.1],
    ["interestPercent", null],
    ["fixedYears", 0],
    ["fixedYears", 41],
    ["fixedYears", 2.5],
    ["repaymentPercent", 21],
    ["repaymentPercent", undefined],
    ["monthlyEur", 0],
    ["validUntil", "2027-02-30"],
    ["validUntil", "next week"],
    ["note", "n".repeat(501)],
    ["note", 5],
  ])("refuses %s = %j", (key, value) => {
    expect(whole({ ...offer, [key]: value })).toMatchObject({ ok: false });
  });

  it("refuses what is no object", () => {
    for (const body of [null, undefined, "offer", []]) expect(whole(body)).toMatchObject({ ok: false });
  });

  it("reads only the keys a change has", () => {
    expect(readFinancingOffer({ monthlyEur: null, other: 1 }, true)).toEqual({ ok: true, offer: { monthlyEur: null } });
    expect(readFinancingOffer({}, true)).toEqual({ ok: true, offer: {} });
    expect(readFinancingOffer({ lender: null }, true)).toMatchObject({ ok: false });
  });
});

describe("computedMonthlyEur", () => {
  it("is the annuity from the rate and the first year's repayment, rounded", () => {
    expect(computedMonthlyEur(offer)).toBe(1400);
    expect(computedMonthlyEur({ loanEur: 100000, interestPercent: 3.55, repaymentPercent: 2 })).toBe(463);
    expect(computedMonthlyEur({ loanEur: 100000, interestPercent: 0, repaymentPercent: 0 })).toBe(0);
  });
});
