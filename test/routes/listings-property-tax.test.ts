import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

describe("an apartment's property tax through the routes", () => {
  clearIngestTokenAfterEach();

  it("is part of the monthly figures of a bought apartment and follows the assumption", async () => {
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
          sourceUrl: "https://www.immobilienscout24.de/expose/387",
          externalId: "387",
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

    const analysis = await read();
    expect(analysis.monthlyPropertyTax).toBe(21);
    expect(analysis.monthlyRunning).toBe(285 + 21);
    expect(analysis.monthlyTotal).toBe(analysis.monthlyDebt + analysis.monthlyHeating + 285 + 21);

    const { assumptions } = (await app.inject({ method: "GET", url: "/assumptions", headers })).json();
    const put = await app.inject({ method: "PUT", url: "/assumptions", headers, payload: { ...assumptions, apartmentPropertyTaxEurYear: 600 } });
    expect(put.statusCode).toBe(200);
    expect((await read()).monthlyPropertyTax).toBe(50);
    await app.close();
  });
});
