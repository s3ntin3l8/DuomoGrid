import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

describe("special repayment through the routes", () => {
  clearIngestTokenAfterEach();

  it("lowers the debt after the fixed rate and leaves the month and the score alone", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const saved = (
      await app.inject({
        method: "POST",
        url: "/listings",
        headers,
        payload: {
          source: "immobilienscout24",
          sourceUrl: "https://www.immobilienscout24.de/expose/396",
          externalId: "396",
          title: "Flat",
          priceEur: 465000,
          livingAreaM2: 92,
          city: "Darmstadt",
          state: "HE",
          propertyType: "apartment",
          offer: "buy",
          condoFeeEur: 285,
          energyClass: "C",
        },
      })
    ).json();
    const read = async () => (await app.inject({ method: "GET", url: `/listings/${saved.id}`, headers })).json().analysis;
    const assumptions = (await app.inject({ method: "GET", url: "/assumptions", headers })).json().assumptions;
    const put = (body: object) => app.inject({ method: "PUT", url: "/assumptions", headers, payload: { ...assumptions, monthlyBudgetEur: 2500, ...body } });

    await put({ specialRepaymentEurYear: 0 });
    const before = await read();
    expect((await put({ specialRepaymentEurYear: 5000 })).statusCode).toBe(200);
    const after = await read();

    expect(before.specialRepaymentEurYear).toBe(0);
    expect(before.debtFreeAfterYears).toBe(30);
    expect(after.specialRepaymentEurYear).toBe(5000);
    expect(after.debtFreeAfterYears).toBeLessThan(30);
    expect(after.remainingDebtEur).toBeLessThan(before.remainingDebtEur - 50000);
    expect(after.refinanceMonthlyPlus1Eur).toBeLessThan(before.refinanceMonthlyPlus1Eur);
    expect(after.refinanceMonthlyPlus2Eur).toBeLessThan(before.refinanceMonthlyPlus2Eur);
    expect([after.monthlyDebt, after.monthlyTotal, after.score]).toEqual([before.monthlyDebt, before.monthlyTotal, before.score]);
    expect(after.subscores).toEqual(before.subscores);
    await app.close();
  });
});
