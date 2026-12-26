import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { analyze } from "../../src/domain/analyze.js";
import type { DeskListing } from "../../web/src/api.js";
import { termYearsToRepayment, tryNumbers } from "../../web/src/whatIf.js";

const headers = { authorization: "Bearer test-token" };

type App = Awaited<ReturnType<typeof buildApp>>;

const BASE = { source: "manual", offer: "buy", city: "Darmstadt", postalCode: "64283", yearBuilt: 1970, energyClass: "F" };

/** Three purchases whose figures depend on different inputs: facts from the text, a parking space, a leasehold house. */
const FIXTURES = [
  {
    ...BASE, externalId: "c1", sourceUrl: "https://example.org/calculator-1", title: "Flat with a heat pump in the text", propertyType: "apartment",
    priceEur: 365000, livingAreaM2: 82, condoFeeEur: 290, description: { object: "Die Wohnung wird mit einer Wärmepumpe beheizt." },
  },
  {
    ...BASE, externalId: "c2", sourceUrl: "https://example.org/calculator-2", title: "Flat with parking", propertyType: "apartment",
    priceEur: 289000, livingAreaM2: 78, condoFeeEur: 310, parkingPriceEur: 18000, parkingSpaces: 1, commissionPercent: 2.38,
  },
  {
    ...BASE, externalId: "c3", sourceUrl: "https://example.org/calculator-3", title: "Leasehold house", propertyType: "house",
    priceEur: 420000, livingAreaM2: 130, leasehold: true, groundRentEur: 120,
  },
];

describe("the calculator's inputs", () => {
  let app: App;

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
  });

  afterEach(async () => {
    await app.close();
  });

  async function saved(payload: (typeof FIXTURES)[number]): Promise<DeskListing> {
    const created = await app.inject({ method: "POST", url: "/listings", headers, payload });
    expect(created.statusCode).toBeLessThan(300);
    return (await app.inject({ method: "GET", url: `/listings/${created.json().id}`, headers })).json();
  }

  it.each(FIXTURES)("repeat the server's analysis: $title", async (fixture) => {
    const row = await saved(fixture);
    const { assumptions } = (await app.inject({ method: "GET", url: "/assumptions", headers })).json();
    const inputs = row.analysisInputs!;
    expect(analyze(inputs.listing, assumptions, inputs.market)).toEqual(row.analysis);

    const trial = tryNumbers(row, assumptions, {
      equityEur: row.analysis.equityEur!,
      interestPercent: assumptions.interestPercent,
      repaymentPercent: termYearsToRepayment(assumptions.interestPercent, assumptions.termYears),
    })!;
    expect(trial.monthlyTotal).toBe(row.analysis.monthlyTotal);
    expect(trial.monthlyDebt).toBe(row.analysis.monthlyDebt);
    expect(trial.cashToCloseEur).toBe(row.analysis.cashToCloseEur);
  });

  it("are left off the list", async () => {
    await saved(FIXTURES[0]!);
    const list = (await app.inject({ method: "GET", url: "/listings", headers })).json();
    expect(list[0].analysisInputs).toBeNull();
  });
});
