import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings, observations } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

describe("listings", () => {
  clearIngestTokenAfterEach();

  it("writes a rental price change onto the cold rent the analysis uses", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const created = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: {
        v: 1,
        source: "immowelt",
        sourceUrl: "https://www.immowelt.de/expose/iw-1",
        externalId: "iw-1",
        title: "Rental",
        priceEur: 1000,
        warmRentEur: 1400,
        livingAreaM2: 50,
        city: "Darmstadt",
        state: "HE",
        propertyType: "apartment",
        listingKind: "rent",
      },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;
    expect(created.json().listing.coldRentEur).toBe(1000);
    expect(created.json().analysis.rentPerM2).toBe(20);
    expect(created.json().analysis.score).toBeNull();

    const priced = await app.inject({
      method: "PATCH",
      url: `/listings/${id}`,
      headers,
      payload: { priceEur: 1200 },
    });
    expect(priced.statusCode).toBe(200);
    expect(priced.json().listing.offer).toBe("rent");
    expect(priced.json().listing.priceEur).toBe(1200);
    expect(priced.json().listing.coldRentEur).toBe(1200);
    expect(priced.json().listing.warmRentEur).toBe(1400);
    expect(priced.json().analysis.rentPerM2).toBe(24);
    expect(priced.json().analysis.score).toBeNull();
    expect(priced.json().observations).toHaveLength(2);

    const repeat = await app.inject({
      method: "PATCH",
      url: `/listings/${id}`,
      headers,
      payload: { priceEur: 1200 },
    });
    expect(repeat.json().observations).toHaveLength(2);
    expect(repeat.json().listing.coldRentEur).toBe(1200);

    const zero = await app.inject({
      method: "PATCH",
      url: `/listings/${id}`,
      headers,
      payload: { priceEur: 0 },
    });
    expect(zero.statusCode).toBe(400);
    expect(app.db.select().from(listings).where(eq(listings.id, id)).all()[0]?.coldRentEur).toBe(1200);
    await app.close();
  });

  it("builds the price history from saves and the portal's earlier price, and keeps the first one reported", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const base = {
      source: "immowelt",
      sourceUrl: "https://www.immowelt.de/expose/dddd",
      externalId: "dddd",
      title: "History",
      livingAreaM2: 100,
      city: "Hepberg",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
      listedAt: "2026-10-30T12:00:00.000Z",
    };
    const first = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 319000, portalPreviousPriceEur: 329000 } });
    const id = first.json().id as string;
    expect(first.json().priceHistory).toMatchObject({ firstKnownPriceEur: 329000, currentPriceEur: 319000, reductions: 1, startedBasis: "portal" });
    expect(first.json().priceHistory.points[0]).toEqual({ priceEur: 329000, at: null, source: "portal" });

    // The portal cuts again and now reports 319000 as the earlier price. 329000 is the one that predates what we saw.
    const second = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 299000, portalPreviousPriceEur: 319000 } });
    expect(second.json().priceHistory.points.map((point: { priceEur: number }) => point.priceEur)).toEqual([329000, 319000, 299000]);
    expect(second.json().priceHistory).toMatchObject({ reductions: 2, currentPriceEur: 299000, firstKnownPriceEur: 329000 });
    expect(second.json().priceHistory.totalChangePct).toBeCloseTo((-30000 / 329000) * 100);

    // A save without the key keeps it too, and the same price adds no observation.
    await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 299000 } });
    const stored = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
    expect(stored?.portalPreviousPriceEur).toBe(329000);
    expect(app.db.select().from(observations).where(eq(observations.listingId, id)).all()).toHaveLength(2);

    // The list caps the observations it sends at 12; the history behind priceHistory does not.
    for (let price = 298000; price > 298000 - 15 * 1000; price -= 1000) {
      await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: price } });
    }
    type Row = { id: string; observations: unknown[]; priceHistory: { reductions: number } };
    const listed = ((await app.inject({ method: "GET", url: "/listings", headers })).json() as Row[]).find((item) => item.id === id) as Row;
    expect(listed.observations).toHaveLength(12);
    expect(listed.priceHistory.reductions).toBe(17);
    const detail = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json() as Row;
    expect(detail.observations).toHaveLength(17);
    await app.close();
  });

  it("refreshes only a saved listing when asked to update only, and never saves a new one", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const payload = {
      source: "immobilienscout24",
      sourceUrl: "https://www.immobilienscout24.de/expose/777001",
      externalId: "777001",
      title: "Update only",
      priceEur: 400000,
      livingAreaM2: 80,
      city: "Landshut",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
    };
    const before = app.db.select().from(listings).all().length;
    const unsaved = await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload });
    expect(unsaved.statusCode).toBe(204);
    expect(unsaved.body).toBe("");
    expect(app.db.select().from(listings).all()).toHaveLength(before);

    const saved = await app.inject({ method: "POST", url: "/listings", headers, payload });
    expect(saved.statusCode).toBe(201);
    const id = saved.json().id as string;
    await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { notes: "keep me", status: "visit" } });

    const refreshed = await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: { ...payload, priceEur: 380000 } });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json().created).toBe(false);
    expect(refreshed.json().id).toBe(id);
    expect(refreshed.json().notes).toBe("keep me");
    expect(refreshed.json().status).toBe("visit");
    expect(refreshed.json().priceHistory.reductions).toBe(1);
    expect(app.db.select().from(observations).where(eq(observations.listingId, id)).all()).toHaveLength(2);

    // The guard still applies to the query form.
    const denied = await app.inject({ method: "POST", url: "/listings?updateOnly=1", payload });
    expect(denied.statusCode).toBe(401);
    await app.close();
  });

  it("treats an update-only save as a price check: corrections stay, nothing is erased, a null price is not recorded", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const payload = {
      source: "immobilienscout24",
      sourceUrl: "https://www.immobilienscout24.de/expose/777002",
      externalId: "777002",
      title: "Price check",
      priceEur: 400000,
      livingAreaM2: 80,
      rooms: 3,
      city: "Landshut",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
      energyClass: "C",
      description: { object: "Original text." },
    };
    const saved = await app.inject({ method: "POST", url: "/listings", headers, payload });
    const id = saved.json().id as string;
    await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { livingAreaM2: 95, city: "Corrected" } });

    // The page shows a new price, a different area, no rooms, and a partly loaded description.
    const checked = await app.inject({
      method: "POST",
      url: "/listings?updateOnly=true",
      headers,
      payload: { ...payload, priceEur: 380000, livingAreaM2: 60, rooms: null, energyClass: null, description: { object: "Different." }, listedAt: "2026-11-01T00:00:00.000Z" },
    });
    expect(checked.statusCode).toBe(200);
    const after = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    expect(after.listing).toMatchObject({ priceEur: 380000, livingAreaM2: 95, city: "Corrected", rooms: 3, energyClass: "C", listedAt: "2026-11-01T00:00:00.000Z" });
    expect(after.listing.description.object).toBe("Original text.");
    expect(app.db.select().from(observations).where(eq(observations.listingId, id)).all()).toHaveLength(2);

    // A page that shows no price does not null the stored one.
    const blank = await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: { ...payload, priceEur: null } });
    expect(blank.statusCode).toBe(200);
    expect(blank.json().listing.priceEur).toBe(380000);
    expect(app.db.select().from(observations).where(eq(observations.listingId, id)).all()).toHaveLength(2);

    // The same price again writes nothing at all.
    const stamp = app.db.select().from(listings).where(eq(listings.id, id)).all()[0]?.updatedAt;
    await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: { ...payload, priceEur: 380000, listedAt: "2026-11-01T00:00:00.000Z" } });
    expect(app.db.select().from(listings).where(eq(listings.id, id)).all()[0]?.updatedAt).toBe(stamp);
    await app.close();
  });

  it("refuses a save with no listing data over a stored exposé, and writes neither a column nor an observation", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const payload = {
      source: "immobilienscout24",
      sourceUrl: "https://www.immobilienscout24.de/expose/777003",
      externalId: "777003",
      title: "Altstadt apartment",
      priceEur: 465000,
      livingAreaM2: 92,
      rooms: 3,
      city: "Landshut",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
    };
    const saved = await app.inject({ method: "POST", url: "/listings", headers, payload });
    expect(saved.statusCode).toBe(201);
    const id = saved.json().id as string;
    const before = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
    const observationsBefore = app.db.select().from(observations).where(eq(observations.listingId, id)).all();

    // What an installed extension sends while ImmoScout24 shows its bot check: the right id, the interstitial title,
    // and none of the listing data.
    const interstitial = {
      ...payload,
      title: "Gleich geht’s weiter",
      priceEur: null,
      coldRentEur: null,
      livingAreaM2: null,
      plotAreaM2: null,
      rooms: null,
      city: "",
    };
    const refused = await app.inject({ method: "POST", url: "/listings", headers, payload: interstitial });
    expect(refused.statusCode).toBe(422);
    expect(typeof refused.json().error).toBe("string");

    const after = app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
    expect(after?.title).toBe("Altstadt apartment");
    expect(after?.livingAreaM2).toBe(92);
    expect(after?.rooms).toBe(3);
    expect(after?.city).toBe("Landshut");
    expect(after?.updatedAt).toBe(before?.updatedAt);
    expect(app.db.select().from(observations).where(eq(observations.listingId, id)).all()).toEqual(observationsBefore);

    // The price check stores no null price already; an interstitial-shaped body stays a no-op there, not a 422.
    const checked = await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: interstitial });
    expect(checked.statusCode).toBe(200);
    expect(checked.json().listing).toMatchObject({ title: "Altstadt apartment", priceEur: 465000, livingAreaM2: 92, rooms: 3 });
    expect(app.db.select().from(observations).where(eq(observations.listingId, id)).all()).toEqual(observationsBefore);

    // A new row with none of these is still created, so a caller that stores a sparse row is not broken.
    const sparse = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: { source: "manual", title: "Manual note", priceEur: null, livingAreaM2: null, plotAreaM2: null, rooms: null },
    });
    expect(sparse.statusCode).toBe(201);
    expect(sparse.json().created).toBe(true);
    await app.close();
  });

  it("refuses a re-save with area and rooms but no price over a priced listing unless priceOnRequest is true", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const buyPayload = {
      source: "immobilienscout24",
      sourceUrl: "https://www.immobilienscout24.de/expose/777004",
      externalId: "777004",
      title: "Altstadt apartment",
      priceEur: 465000,
      livingAreaM2: 92,
      rooms: 3,
      city: "Landshut",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
    };

    const saved = await app.inject({ method: "POST", url: "/listings", headers, payload: buyPayload });
    expect(saved.statusCode).toBe(201);
    const id = saved.json().id as string;

    // 1. Re-save with area and rooms, no price, interstitial title, no priceOnRequest -> 422.
    const partial = {
      ...buyPayload,
      title: "Gleich geht's weiter",
      priceEur: null,
      coldRentEur: null,
    };
    const refused = await app.inject({ method: "POST", url: "/listings", headers, payload: partial });
    expect(refused.statusCode).toBe(422);
    expect(refused.json().error).toBe(
      "The save has no price, but the stored listing has one. The page has probably not loaded completely; nothing was stored.",
    );
    const detailAfterRefusal = await app.inject({ method: "GET", url: `/listings/${id}`, headers });
    expect(detailAfterRefusal.statusCode).toBe(200);
    expect(detailAfterRefusal.json().listing.title).toBe("Altstadt apartment");
    expect(detailAfterRefusal.json().listing.priceEur).toBe(465000);
    expect(detailAfterRefusal.json().observations.map((o: { priceEur: number | null }) => o.priceEur)).toEqual([465000]);

    // 2. Same re-save with priceOnRequest: true -> 200; observations [465000, null].
    const removed = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: { ...partial, priceOnRequest: true },
    });
    expect(removed.statusCode).toBe(200);
    const detailAfterRemoval = await app.inject({ method: "GET", url: `/listings/${id}`, headers });
    expect(detailAfterRemoval.json().listing.title).toBe("Gleich geht's weiter");
    expect(detailAfterRemoval.json().listing.priceEur).toBeNull();
    expect(detailAfterRemoval.json().observations.map((o: { priceEur: number | null }) => o.priceEur)).toEqual([null, 465000]);

    // 3. Stored listing whose newest observation is already null, re-saved with no price -> 200.
    const again = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: { ...partial, title: "Updated without price" },
    });
    expect(again.statusCode).toBe(200);
    const detailAfterNull = await app.inject({ method: "GET", url: `/listings/${id}`, headers });
    expect(detailAfterNull.json().listing.title).toBe("Updated without price");
    expect(detailAfterNull.json().listing.priceEur).toBeNull();
    expect(detailAfterNull.json().observations.map((o: { priceEur: number | null }) => o.priceEur)).toEqual([null, null, 465000]);

    // 4. Rental with cold rent stored, re-saved with no cold rent and no priceOnRequest -> 422, cold rent kept.
    const rentPayload = {
      source: "immobilienscout24",
      sourceUrl: "https://www.immobilienscout24.de/expose/777005",
      externalId: "777005",
      title: "City flat",
      offer: "rent",
      coldRentEur: 1200,
      livingAreaM2: 65,
      rooms: 2,
      city: "Landshut",
      propertyType: "apartment",
    };
    const savedRent = await app.inject({ method: "POST", url: "/listings", headers, payload: rentPayload });
    expect(savedRent.statusCode).toBe(201);
    const rentId = savedRent.json().id as string;

    const refusedRent = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: { ...rentPayload, title: "Gleich geht's weiter", priceEur: null, coldRentEur: null },
    });
    expect(refusedRent.statusCode).toBe(422);
    const rentDetail = await app.inject({ method: "GET", url: `/listings/${rentId}`, headers });
    expect(rentDetail.json().listing.title).toBe("City flat");
    expect(rentDetail.json().listing.priceEur).toBe(1200);
    expect(rentDetail.json().observations.map((o: { priceEur: number | null }) => o.priceEur)).toEqual([1200]);

    // 5. First save with no price but an area -> 201.
    const firstNoPrice = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: {
        source: "immobilienscout24",
        sourceUrl: "https://www.immobilienscout24.de/expose/777006",
        externalId: "777006",
        title: "New on request",
        priceEur: null,
        livingAreaM2: 80,
      },
    });
    expect(firstNoPrice.statusCode).toBe(201);
    expect(firstNoPrice.json().created).toBe(true);
    const firstNoPriceId = firstNoPrice.json().id as string;
    const firstNoPriceDetail = await app.inject({ method: "GET", url: `/listings/${firstNoPriceId}`, headers });
    expect(firstNoPriceDetail.json().listing.title).toBe("New on request");
    expect(firstNoPriceDetail.json().listing.priceEur).toBeNull();
    expect(firstNoPriceDetail.json().observations.map((o: { priceEur: number | null }) => o.priceEur)).toEqual([null]);

    await app.close();
  });

  it("counts prices seen, not rows, and lets the portal's price win over a hand-corrected one", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const base = {
      source: "immowelt",
      sourceUrl: "https://www.immowelt.de/expose/seen1",
      externalId: "seen1",
      title: "Seen",
      livingAreaM2: 100,
      city: "Hepberg",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
    };
    // The first save had no price, so a row exists but no price has been seen. The earlier price is still accepted.
    const first = await app.inject({ method: "POST", url: "/listings", headers, payload: base });
    const id = first.json().id as string;
    const priced = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 300000, portalPreviousPriceEur: 320000 } });
    expect(priced.json().priceHistory.points.map((point: { priceEur: number }) => point.priceEur)).toEqual([320000, 300000]);
    expect(app.db.select().from(listings).where(eq(listings.id, id)).all()[0]?.portalPreviousPriceEur).toBe(320000);

    // A price corrected by hand is an observation, and the portal's price replaces it on the next price check.
    await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { priceEur: 250000 } });
    const checked = await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: { ...base, priceEur: 300000 } });
    expect(checked.json().listing.priceEur).toBe(300000);
    await app.close();
  });

  it("keeps a rental's cold rent in step when an update-only save sees a new rent", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const payload = {
      source: "immowelt",
      sourceUrl: "https://www.immowelt.de/expose/rent1",
      externalId: "rent1",
      title: "Rent",
      priceEur: 1400,
      coldRentEur: 1400,
      livingAreaM2: 70,
      city: "Landshut",
      state: "BY",
      propertyType: "apartment",
      listingKind: "rent",
    };
    const saved = await app.inject({ method: "POST", url: "/listings", headers, payload });
    const id = saved.json().id as string;
    const checked = await app.inject({ method: "POST", url: "/listings?updateOnly=1", headers, payload: { ...payload, priceEur: 1350, coldRentEur: 1350 } });
    expect(checked.json().listing.coldRentEur).toBe(1350);
    expect(checked.json().analysis.rentPerM2).toBeCloseTo(1350 / 70);
    expect(checked.json().analysis.score).toBeNull();
    expect(app.db.select().from(observations).where(eq(observations.listingId, id)).all()).toHaveLength(2);
    await app.close();
  });

  it("ignores an earlier price that arrives after this desk has seen the price move", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const base = {
      source: "immowelt",
      sourceUrl: "https://www.immowelt.de/expose/late1",
      externalId: "late1",
      title: "Late",
      livingAreaM2: 100,
      city: "Hepberg",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
    };
    const first = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 500000 } });
    const id = first.json().id as string;
    await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 450000 } });
    const late = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 400000, portalPreviousPriceEur: 450000 } });
    expect(app.db.select().from(listings).where(eq(listings.id, id)).all()[0]?.portalPreviousPriceEur).toBeNull();
    expect(late.json().priceHistory.points.map((point: { priceEur: number }) => point.priceEur)).toEqual([500000, 450000, 400000]);
    expect(late.json().priceHistory).toMatchObject({ reductions: 2, increases: 0 });
    await app.close();
  });

  it("adds parking to the cash needed and raises history flags, with the same result on the list and the detail", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const base = {
      source: "immobilienscout24",
      sourceUrl: "https://www.immobilienscout24.de/expose/888001",
      externalId: "888001",
      title: "Parking",
      priceEur: 549000,
      livingAreaM2: 128,
      city: "Kösching",
      state: "BY",
      propertyType: "apartment",
      listingKind: "sale",
      energyClass: "A+",
      parkingSpaces: 2,
      parkingPriceEur: 10000,
    };
    const created = await app.inject({ method: "POST", url: "/listings", headers, payload: base });
    const id = created.json().id as string;
    expect(created.json().analysis).toMatchObject({ parkingEur: 20000, transferTaxPercent: 3.5 });
    // 569000 * 3.5 percent: the tax is charged on the parking as well.
    expect(created.json().analysis.transferTaxEur).toBe(19915);
    expect(created.json().analysis.pricePerLivingM2).toBeCloseTo(549000 / 128);
    await app.inject({ method: "POST", url: "/listings", headers, payload: { ...base, priceEur: 499000 } });

    type Row = { id: string; analysis: { score: number | null; flags: { title: string }[] } };
    const viaList = ((await app.inject({ method: "GET", url: "/listings", headers })).json() as Row[]).find((item) => item.id === id) as Row;
    const viaDetail = (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json() as Row;
    expect(viaList.analysis.score).toBe(viaDetail.analysis.score);
    const titles = viaDetail.analysis.flags.map((flag) => flag.title);
    expect(titles).toEqual(expect.arrayContaining(["Parking is priced separately", "Price has been reduced"]));
    expect(viaList.analysis.flags.map((flag) => flag.title)).toEqual(titles);
    await app.close();
  });
});

describe("listings price cut", () => {
  clearIngestTokenAfterEach();

  it("raises the price subscore beyond the effect of the lower price", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const save = async (externalId: string, priceEur: number) => {
      const response = await app.inject({
        method: "POST",
        url: "/listings",
        headers,
        payload: {
          source: "immowelt",
          sourceUrl: `https://www.immowelt.de/expose/${externalId}`,
          externalId,
          title: "Cut",
          priceEur,
          livingAreaM2: 92,
          city: "Darmstadt",
          state: "HE",
          propertyType: "apartment",
          listingKind: "sale",
        },
      });
      const body = response.json() as { analysis: { subscores: { key: string; score: number; note: string }[] } };
      const price = body.analysis.subscores.find((part) => part.key === "price");
      if (!price) throw new Error("no price subscore");
      return price;
    };

    await save("cut1", 500000);
    const cut = await save("cut1", 465000);
    const fresh = await save("fresh1", 465000);
    expect(cut.score).toBe(fresh.score + 5);
    expect(cut.note).toContain("price cut by 7 percent");
    expect(fresh.note).not.toContain("price cut");
    await app.close();
  });
});
