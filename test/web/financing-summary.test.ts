import { describe, expect, it } from "vitest";
import type { Assumptions } from "../../web/src/api";
import { financingSummary } from "../../web/src/assumptions/Financing";

describe("financingSummary", () => {
  it("names interest and the repayment in the first year", () => {
    expect(financingSummary({ interestPercent: 0, termYears: 25 } as Assumptions)).toBe("0.00 % · 4.00 % repayment");
  });
});
