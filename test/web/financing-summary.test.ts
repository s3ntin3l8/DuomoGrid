import { describe, expect, it } from "vitest";
import type { Assumptions } from "../../web/src/api";
import { financingSummary } from "../../web/src/assumptions/Financing";

const summary = (termYears: number) => financingSummary({ interestPercent: 3.5, termYears } as Assumptions);

describe("financingSummary", () => {
  it("names one year in the singular", () => {
    expect(summary(1)).toBe("3.50 % · 1 year");
    expect(summary(30)).toBe("3.50 % · 30 years");
  });
});
