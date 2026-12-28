import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { financingOffers } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };
const offer = { lender: "Musterbank", loanEur: 300000, interestPercent: 3.6, fixedYears: 10, repaymentPercent: 2 };

async function setup(listingKind: "sale" | "rent" = "sale") {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  const externalId = crypto.randomUUID();
  const payload = {
    source: "immowelt", title: "Flat to finance", priceEur: listingKind === "rent" ? 900 : 300000, livingAreaM2: 80, city: "Ingolstadt",
    state: "BY", propertyType: "apartment", listingKind, externalId, sourceUrl: `https://www.immowelt.de/expose/${externalId}`,
  };
  const id = (await app.inject({ method: "POST", url: "/listings", headers, payload })).json().id as string;
  const base = `/listings/${id}/financing-offers`;
  const post = (body: object) => app.inject({ method: "POST", url: base, headers, payload: body });
  const list = async () => (await app.inject({ method: "GET", url: base, headers })).json().offers;
  const detail = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  const stored = () => app.db.select().from(financingOffers).where(eq(financingOffers.listingId, id)).all();
  return { app, id, base, payload, post, list, detail, stored };
}

describe("financing offer routes", () => {
  clearIngestTokenAfterEach();

  it("creates, lists, changes and deletes offers in the order they were added", async () => {
    const { app, base, post, list, detail } = await setup();
    const first = await post({ ...offer, monthlyEur: 1450, validUntil: "2027-01-31", note: "Phone call" });
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({ ...offer, monthlyEur: 1450, validUntil: "2027-01-31", note: "Phone call", computedMonthlyEur: 1400 });
    await post({ ...offer, lender: "Broker" });
    expect((await list()).map((item: { lender: string }) => item.lender)).toEqual(["Musterbank", "Broker"]);

    const url = `${base}/${first.json().id}`;
    const changed = await app.inject({ method: "PATCH", url, headers, payload: { interestPercent: 4, monthlyEur: null } });
    expect(changed.json()).toMatchObject({ lender: "Musterbank", note: "Phone call", monthlyEur: null, computedMonthlyEur: 1500 });
    const unchanged = await app.inject({ method: "PATCH", url, headers, payload: {} });
    expect(unchanged.json()).toEqual(changed.json());
    expect((await detail()).financingOffers.map((item: { lender: string }) => item.lender)).toEqual(["Musterbank", "Broker"]);

    expect((await app.inject({ method: "DELETE", url, headers })).json()).toEqual({ deleted: true });
    expect((await list()).map((item: { lender: string }) => item.lender)).toEqual(["Broker"]);
    await app.close();
  });

  it("counts on the list, changes no analysis and survives a re-save", async () => {
    const { app, id, payload, post, detail } = await setup();
    const rows = async () => (await app.inject({ method: "GET", url: "/listings", headers })).json();
    const rowOf = async () => (await rows()).find((row: { id: string }) => row.id === id);
    const before = await detail();
    expect(before).toMatchObject({ financingOffers: [], financingOfferCount: 0 });
    await post({ ...offer, interestPercent: 9, monthlyEur: 5000 });
    const after = await detail();
    expect(after.analysis).toEqual(before.analysis);
    expect(after.maxOffer).toEqual(before.maxOffer);
    expect(await rowOf()).toMatchObject({ financingOffers: null, financingOfferCount: 1, analysis: before.analysis });
    await app.inject({ method: "POST", url: "/listings", headers, payload });
    expect((await detail()).financingOffers).toHaveLength(1);
    await app.close();
  });

  it("answers 400 for a rental and for bad figures, and writes nothing", async () => {
    const rental = await setup("rent");
    const refused = await rental.post(offer);
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toEqual({ error: "A rental has no financing offers." });
    expect(rental.stored()).toEqual([]);
    await rental.app.close();

    const { app, base, post, stored } = await setup();
    for (const body of [{}, { ...offer, loanEur: 0 }, { ...offer, fixedYears: 41 }]) expect((await post(body)).statusCode).toBe(400);
    expect(stored()).toEqual([]);
    const id = (await post(offer)).json().id;
    const bad = await app.inject({ method: "PATCH", url: `${base}/${id}`, headers, payload: { interestPercent: 21 } });
    expect(bad.statusCode).toBe(400);
    expect(stored()[0]?.interestPercent).toBe(3.6);
    await app.close();
  });

  it("answers 404 for an unknown listing and for an offer of another listing", async () => {
    const { app, payload, post, stored } = await setup();
    const id = (await post(offer)).json().id;
    const externalId = crypto.randomUUID();
    const second = { ...payload, externalId, sourceUrl: `https://www.immowelt.de/expose/${externalId}` };
    const otherId = (await app.inject({ method: "POST", url: "/listings", headers, payload: second })).json().id;
    const missing = "/listings/nope/financing-offers";
    expect((await app.inject({ method: "GET", url: missing, headers })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: missing, headers, payload: offer })).statusCode).toBe(404);
    for (const method of ["PATCH", "DELETE"] as const) {
      const url = `/listings/${otherId}/financing-offers/${id}`;
      expect((await app.inject({ method, url, headers, payload: {} })).statusCode).toBe(404);
    }
    expect(stored()).toHaveLength(1);
    await app.close();
  });

  it("is guarded on every verb", async () => {
    const { app, base, post, stored } = await setup();
    const id = (await post(offer)).json().id;
    const calls = [
      { method: "GET", url: base },
      { method: "POST", url: base, payload: offer },
      { method: "PATCH", url: `${base}/${id}`, payload: { lender: "x" } },
      { method: "DELETE", url: `${base}/${id}` },
    ] as const;
    for (const call of calls) {
      expect((await app.inject(call)).statusCode).toBe(401);
      expect((await app.inject({ ...call, headers: { authorization: "Bearer wrong" } })).statusCode).toBe(401);
    }
    app.config.INGEST_TOKEN = "";
    for (const call of calls) expect((await app.inject({ ...call, headers })).statusCode).toBe(503);
    expect(stored()).toHaveLength(1);
    expect(stored()[0]?.lender).toBe("Musterbank");
    await app.close();
  });

  it("removes the offers with the listing", async () => {
    const { app, id, post, stored } = await setup();
    await post(offer);
    expect((await app.inject({ method: "DELETE", url: `/listings/${id}`, headers })).statusCode).toBe(200);
    expect(stored()).toEqual([]);
    await app.close();
  });
});
