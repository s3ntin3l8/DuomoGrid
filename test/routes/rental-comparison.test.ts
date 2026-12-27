import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";

describe("GET /listings/:id of a rental", () => {
  it("compares renting with buying a similar home once a purchase is saved, and never scores it", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const post = async (externalId: string, payload: Record<string, unknown>) => {
      const response = await app.inject({
        method: "POST",
        url: "/listings",
        headers,
        payload: { sourceUrl: `https://example.test/${externalId}`, externalId, title: externalId, city: "Darmstadt", state: "HE", propertyType: "apartment", ...payload },
      });
      expect(response.statusCode).toBe(201);
      return response.json().id as string;
    };
    const get = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    const rental = await post("rental", { offer: "rent", priceEur: 900, livingAreaM2: 60 });

    expect((await get(rental)).rentComparison).toBeNull();

    await post("sale", { listingKind: "sale", priceEur: 240000, livingAreaM2: 60, hausgeldEur: 250 });
    const detail = await get(rental);
    expect(detail.rentComparison.similarHome).toMatchObject({ saleCount: 1, priceEur: 240000, coldRentEur: 900 });
    expect(detail.rentComparison.horizon).not.toBeNull();
    expect(detail.analysis.score).toBeNull();
    expect(detail.maxOffer).toBeNull();

    await app.close();
    delete process.env.INGEST_TOKEN;
  });
});
