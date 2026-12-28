import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { descriptionDigest } from "../../src/services/description-extraction.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

describe("listings heating fuel from the description", () => {
  clearIngestTokenAfterEach();

  it("prices and scores a described heat pump the same on both routes, and keeps a stated fuel", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const rates = (await app.inject({ method: "GET", url: "/assumptions", headers })).json().assumptions.energyRates;
    const payload = {
      source: "immobilienscout24",
      sourceUrl: "https://www.immobilienscout24.de/expose/3093359",
      externalId: "3093359",
      title: "House with a heat pump in the text",
      priceEur: 465000,
      livingAreaM2: 92,
      city: "Darmstadt",
      state: "HE",
      propertyType: "apartment",
      offer: "buy",
      condoFeeEur: 285,
      energyClass: "C",
      heatingSystem: "Zentralheizung",
      description: { object: "Beheizt wird das Haus mit einer Luft-Wasser-Wärmepumpe." },
    };
    const save = async (body: object) => (await app.inject({ method: "POST", url: "/listings", headers, payload: body })).json();
    const saved = await save(payload);
    expect(saved.analysis.heatingEuroPerKwh).toBe(rates.electric);

    const detail = (await app.inject({ method: "GET", url: `/listings/${saved.id}`, headers })).json();
    const list = (await app.inject({ method: "GET", url: "/listings", headers })).json();
    const row = list.find((item: { id: string }) => item.id === saved.id);
    const energy = detail.analysis.subscores.find((item: { key: string }) => item.key === "energy");
    expect(energy.note).toContain("from the description");
    expect(detail.analysis.score).not.toBeNull();
    expect(row.analysis.score).toBe(detail.analysis.score);

    expect(row.analysis.heatingEuroPerKwh).toBe(rates.electric);

    const labelled = await save({ ...payload, heating: "Gas-Zentralheizung" });
    expect(labelled.analysis.heatingEuroPerKwh).toBe(rates.gas);

    const simulate = async (args: object) => {
      const response = await app.inject({
        method: "POST",
        url: "/mcp",
        headers,
        payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "simulate_analysis", arguments: args } },
      });
      return JSON.parse(response.json().result.content[0].text).simulated.monthlyHeating;
    };
    await save({ ...payload, heating: null });
    const described = await simulate({ id: saved.id });
    const overridden = await simulate({ id: saved.id, energySource: "Gas" });
    expect(overridden).toBeLessThan(described);

    const gas = await save({ ...payload, energySource: "Gas" });
    expect(gas.analysis.heatingEuroPerKwh).toBe(rates.gas);
    expect(gas.analysis.subscores.find((item: { key: string }) => item.key === "energy").note).not.toContain("from the description");
    await app.close();
  });
});

describe("listings maximum offer", () => {
  clearIngestTokenAfterEach();

  it("is solved on the detail and left out of the list", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const created = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: { title: "Flat", priceEur: 300000, livingAreaM2: 80, city: "Darmstadt", postalCode: "64283", state: "HE", propertyType: "apartment", hausgeldEur: 300, energyClass: "C", listingKind: "sale" },
    });
    expect(created.statusCode).toBe(201);
    const saved = await app.inject({ method: "PUT", url: "/assumptions", headers, payload: { monthlyBudgetEur: 1800, targetEurPerM2: 3750 } });
    expect(saved.statusCode).toBe(200);
    const detail = (await app.inject({ method: "GET", url: `/listings/${created.json().id}`, headers })).json();
    expect(detail.maxOffer.scoreTarget).toBe(65);
    expect(detail.maxOffer.budgetPriceEur).toBeGreaterThan(0);
    expect(detail.maxOffer.scorePriceEur).toBeGreaterThan(0);
    const listed = (await app.inject({ method: "GET", url: "/listings", headers })).json();
    expect(listed[0].maxOffer).toBeNull();
    await app.close();
  });
});

describe("listings target price by property type", () => {
  clearIngestTokenAfterEach();

  it("scores a house against its own target and leaves an apartment on the general one", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const post = async (propertyType: string) => {
      const payload = { sourceUrl: `https://example.test/${propertyType}`, title: propertyType, priceEur: 300000, livingAreaM2: 80, city: "Darmstadt", state: "HE", propertyType, listingKind: "sale" };
      const response = await app.inject({ method: "POST", url: "/listings", headers, payload });
      expect(response.statusCode).toBe(201);
      return response.json().id as string;
    };
    const house = await post("house");
    const flat = await post("apartment");
    const saved = await app.inject({ method: "PUT", url: "/assumptions", headers, payload: { targetEurPerM2: 3000, targetEurPerM2ByType: { house: 4500 } } });
    expect(saved.statusCode).toBe(200);
    const note = async (id: string) => {
      const detail = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
      return detail.analysis.subscores.find((part: { key: string }) => part.key === "price").note as string;
    };
    expect(await note(house)).toBe("Against your target for houses of 4500 EUR/m2");
    expect(await note(flat)).toBe("Against your target of 3000 EUR/m2");
    await app.close();
  });
});

describe("listings rent comparison", () => {
  clearIngestTokenAfterEach();

  it("compares a purchase with the saved rentals of a similar size, and says nothing when the cost of owning is incomplete", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const post = async (payload: Record<string, unknown>) => {
      const response = await app.inject({ method: "POST", url: "/listings", headers, payload: { city: "Darmstadt", postalCode: "64283", state: "HE", propertyType: "apartment", ...payload } });
      expect(response.statusCode).toBe(201);
      return response.json().id as string;
    };
    const flat = await post({ sourceUrl: "https://example.test/buy-1", externalId: "buy-1", title: "Flat", priceEur: 300000, livingAreaM2: 80, hausgeldEur: 300, energyClass: "C", listingKind: "sale" });
    const noFee = await post({ sourceUrl: "https://example.test/buy-2", externalId: "buy-2", title: "Flat without a fee", priceEur: 300000, livingAreaM2: 80, energyClass: "C", listingKind: "sale" });
    await post({ sourceUrl: "https://example.test/rent-1", externalId: "rent-1", title: "Similar rental", offer: "rent", priceEur: 1200, livingAreaM2: 75 });
    await post({ sourceUrl: "https://example.test/rent-2", externalId: "rent-2", title: "Studio", offer: "rent", priceEur: 500, livingAreaM2: 30 });

    const detail = (await app.inject({ method: "GET", url: `/listings/${flat}`, headers })).json();
    // The studio is not a similar size, so only one rental counts.
    expect(detail.rentComparison.rentCount).toBe(1);
    expect(detail.rentComparison.medianColdRentEur).toBe(1200);
    const horizon = detail.rentComparison.horizon;
    expect(horizon.horizonYears).toBe(10);
    expect(horizon.averageRentMonthlyEur).toBeGreaterThan(1200);
    expect(horizon.netWealthBuyEur - horizon.netWealthRentEur).toBe(horizon.buyAdvantageEur);
    // The purchase is built from the analysis: 300000 plus costs, 20 percent equity. The remaining debt after 10 of 30 years is below the loan.
    expect(horizon.remainingDebtEur).toBeLessThan(detail.analysis.loanEur);
    expect(horizon.remainingDebtEur).toBeGreaterThan(0);
    expect(detail.analysis.monthlyRunning).toBe(321);
    expect(detail.rentComparison).not.toHaveProperty("carryingMinusMedianCold");

    // An apartment with no stated condo fee has an unknown cost of owning, so there is a rent sample but no horizon.
    const incomplete = (await app.inject({ method: "GET", url: `/listings/${noFee}`, headers })).json();
    expect(incomplete.analysis.monthlyRunning).toBeNull();
    expect(incomplete.rentComparison.rentCount).toBe(1);
    expect(incomplete.rentComparison.horizon).toBeNull();

    // Only the rental of a similar size is compared with the purchases; the studio is not.
    const rentals = (await app.inject({ method: "GET", url: "/listings", headers })).json() as { listing: { offer: string }; rentComparison: unknown }[];
    expect(rentals.filter((row) => row.listing.offer === "rent" && row.rentComparison !== null)).toHaveLength(1);
    await app.close();
  });
});

describe("listings flags from the description", () => {
  clearIngestTokenAfterEach();

  type Body = {
    id: string;
    listing: { leasehold: boolean };
    analysis: { score: number; subscores: { key: string; score: number }[]; flags: { title: string; detail: string }[] };
  };

  async function setup() {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const save = async (externalId: string, extra: object): Promise<Body> =>
      (
        await app.inject({
          method: "POST",
          url: "/listings",
          headers,
          payload: {
            source: "immowelt",
            sourceUrl: `https://www.immowelt.de/expose/${externalId}`,
            externalId,
            title: "Flags",
            priceEur: 250000,
            livingAreaM2: 92,
            city: "Darmstadt",
            state: "HE",
            propertyType: "apartment",
            listingKind: "sale",
            leasehold: false,
            ...extra,
          },
        })
      ).json();
    const get = async (id: string): Promise<Body> => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    const list = async (): Promise<Body[]> => (await app.inject({ method: "GET", url: "/listings", headers })).json();
    return { app, save, get, list };
  }

  const price = (body: Body) => body.analysis.subscores.find((part) => part.key === "price")?.score;
  const leaseholdFlag = (body: Body) => body.analysis.flags.find((flag) => flag.title === "Leasehold");

  it("scores a described leasehold the same on both routes, quotes it and leaves the column alone", async () => {
    const { app, save, get, list } = await setup();
    const freehold = await save("flag-free", {});
    const saved = await save("flag-lease", { description: { object: "Erbbaurecht bis 2090." } });
    const detail = await get(saved.id);
    const row = (await list()).find((item) => item.id === saved.id)!;
    expect(price(freehold)).toBeGreaterThan(42);
    expect(price(detail)).toBeLessThanOrEqual(42);
    expect(row.analysis.score).toBe(detail.analysis.score);
    expect(price(row)).toBe(price(detail));
    expect(leaseholdFlag(detail)?.detail).toContain('"Erbbaurecht bis 2090." Check the land register.');
    expect(leaseholdFlag(row)).toEqual(leaseholdFlag(detail));
    expect(detail.analysis.flags.map((flag) => flag.title)).not.toContain("Leasehold mentioned in the text");
    expect(app.db.select().from(listings).where(eq(listings.id, saved.id)).all()[0].leasehold).toBe(false);
    await app.close();
  });

  it("never clears a stored flag", async () => {
    const { app, save, get } = await setup();
    const saved = await save("flag-stored", { leasehold: true, description: { object: "Kein Erbbaurecht." } });
    const detail = await get(saved.id);
    expect(detail.listing.leasehold).toBe(true);
    expect(leaseholdFlag(detail)?.detail).not.toContain("description");
    await app.close();
  });

  it("applies the text rule to a cached extraction that says nothing, and keeps an explicit no", async () => {
    const { app, save, get } = await setup();
    const saved = await save("flag-cached", { description: { object: "Erbbaurecht bis 2090." } });
    const stored = app.db.select().from(listings).where(eq(listings.id, saved.id)).all()[0].descriptionJson!;
    const cache = async (leasehold: boolean | null) => {
      app.db
        .update(listings)
        .set({ llmExtractionJson: JSON.stringify({ descriptionHash: descriptionDigest(stored), items: [], extractedFacts: { leasehold } }) })
        .where(eq(listings.id, saved.id))
        .run();
      return get(saved.id);
    };
    expect(leaseholdFlag(await cache(null))?.detail).toContain("Read from the description. Check the land register.");
    expect(leaseholdFlag(await cache(false))).toBeUndefined();
    await app.close();
  });
});
