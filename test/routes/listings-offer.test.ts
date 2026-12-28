import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

const cleared = { offerEur: null, offerMadeOn: null, offerAnswer: null, counterEur: null, passReason: null };

async function setup(extra: object = {}) {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  const key = crypto.randomUUID();
  const payload = {
    source: "immowelt",
    externalId: key,
    sourceUrl: `https://www.immowelt.de/expose/${key}`,
    title: "Flat to bid on",
    priceEur: 300000,
    livingAreaM2: 80,
    city: "Ingolstadt",
    propertyType: "apartment",
    listingKind: "sale",
    ...extra,
  };
  const created = await app.inject({ method: "POST", url: "/listings", headers, payload });
  const id = created.json().id as string;
  const patch = (body: object) => app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: body });
  const stored = () => app.db.select().from(listings).where(eq(listings.id, id)).all()[0];
  const mcp = async (args: object) => {
    const response = await app.inject({
      method: "POST",
      url: "/mcp",
      headers,
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_listing", arguments: { id, ...args } } },
    });
    return JSON.parse(response.json().result.content[0].text as string);
  };
  return { app, id, payload, created: created.json(), patch, stored, mcp };
}

describe("offer and pass reason", () => {
  clearIngestTokenAfterEach();

  it("sets, changes and clears each field without touching the status", async () => {
    const { app, id, created, patch } = await setup();
    expect(created).toMatchObject({ offer: null, passReason: null });

    const steps: [object, object][] = [
      [{ offerEur: 280000 }, { offer: { eur: 280000, madeOn: null, answer: null, counterEur: null } }],
      [{ offerMadeOn: "2030-03-01" }, { offer: { eur: 280000, madeOn: "2030-03-01" } }],
      [{ offerAnswer: "countered", counterEur: 295000 }, { offer: { answer: "countered", counterEur: 295000 } }],
      [{ passReason: "price" }, { passReason: "price" }],
      [{ offerEur: 285000 }, { offer: { eur: 285000, counterEur: 295000 } }],
      [{ offerMadeOn: "2030-03-02" }, { offer: { madeOn: "2030-03-02" } }],
      [{ counterEur: 290000 }, { offer: { answer: "countered", counterEur: 290000 } }],
      [{ passReason: "location" }, { passReason: "location" }],
      [{ counterEur: null }, { offer: { answer: "countered", counterEur: null } }],
      [{ offerAnswer: "declined" }, { offer: { answer: "declined" } }],
      [{ offerAnswer: null }, { offer: { eur: 285000, answer: null } }],
      [{ offerEur: null }, { offer: { eur: null, madeOn: "2030-03-02" } }],
      [{ offerMadeOn: null }, { offer: null }],
      [{ passReason: null }, { passReason: null }],
    ];
    for (const [body, expected] of steps) {
      const response = await patch(body);
      expect(response.statusCode, JSON.stringify(body)).toBe(200);
      expect(response.json()).toMatchObject({ status: "open", ...expected });
    }

    await patch({ offerEur: 1, passReason: "gone" });
    const statusOnly = await patch({ status: "offer" });
    expect(statusOnly.json()).toMatchObject({ status: "offer", offer: { eur: 1 }, passReason: "gone" });
    const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json() as { id: string }[];
    expect(rows.find((row) => row.id === id)).toMatchObject({ offer: { eur: 1 }, passReason: "gone" });
    const emptied = await patch(cleared);
    expect(emptied.json()).toMatchObject({ status: "offer", offer: null, passReason: null });
    await app.close();
  });

  it("answers 400 for every bad value and stores nothing", async () => {
    const { app, patch, stored } = await setup();
    const bad: object[] = [
      ...["offerEur", "counterEur"].flatMap((key) =>
        [0, -1, 1.5, "280000", "", true].map((value) => ({ offerAnswer: "countered", [key]: value })),
      ),
      { offerAnswer: "maybe" },
      { offerAnswer: "" },
      { passReason: "noise" },
      { passReason: 3 },
      ...["2030-3-1", "01.03.2030", "2030-02-30", "2030-03-01T10:00:00Z", "", 20300301].map((offerMadeOn) => ({ offerMadeOn })),
      { counterEur: 295000 },
      { counterEur: 295000, offerAnswer: "waiting" },
    ];
    for (const body of bad) {
      const response = await patch({ notes: "must not stick", ...body });
      expect(response.statusCode, JSON.stringify(body)).toBe(400);
    }
    expect(stored()).toMatchObject({ ...cleared, notes: "" });

    await patch({ offerAnswer: "countered", counterEur: 295000 });
    for (const offerAnswer of ["accepted", null]) {
      expect((await patch({ offerAnswer })).statusCode).toBe(400);
    }
    expect(stored()).toMatchObject({ offerAnswer: "countered", counterEur: 295000 });
    expect((await patch({ offerAnswer: "accepted", counterEur: null })).statusCode).toBe(200);
    await app.close();
  });

  it("lets a rental take a reason for passing but no offer", async () => {
    const { app, patch, stored, mcp } = await setup({ listingKind: "rent", priceEur: 1200 });
    const passed = await patch({ passReason: "condition" });
    expect(passed.json()).toMatchObject({ passReason: "condition", offer: null });
    expect((await patch({ offerEur: 1100 })).statusCode).toBe(400);
    expect((await mcp({ offerEur: 1100 })).error).toContain("rental");
    expect((await patch({ offerEur: null })).statusCode).toBe(200);
    expect(stored().offerEur).toBeNull();
    await app.close();
  });

  it("keeps all five values through a re-save and a price check", async () => {
    const { app, payload, patch } = await setup();
    await patch({ offerEur: 280000, offerMadeOn: "2030-03-01", offerAnswer: "countered", counterEur: 295000, passReason: "other" });
    const kept = {
      offer: { eur: 280000, madeOn: "2030-03-01", answer: "countered", counterEur: 295000 },
      passReason: "other",
    };
    const resaved = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...payload, priceEur: 299000 } });
    expect(resaved.statusCode).toBe(200);
    expect(resaved.json()).toMatchObject({ created: false, ...kept });
    const checked = await app.inject({
      method: "POST",
      url: "/listings?updateOnly=1",
      headers,
      payload: { ...payload, priceEur: 298000 },
    });
    expect(checked.json()).toMatchObject(kept);
    await app.close();
  });

  it("is written by the MCP update_listing tool with the same checks", async () => {
    const { app, stored, mcp } = await setup();
    const done = await mcp({ offerEur: 280000, offerMadeOn: "2030-03-01", offerAnswer: "countered", counterEur: 295000, passReason: "price" });
    expect(done).toMatchObject({ status: "open", offer: { eur: 280000, counterEur: 295000 }, passReason: "price" });
    for (const args of [{ offerEur: 0 }, { offerMadeOn: "soon" }, { offerAnswer: "maybe" }, { passReason: "noise" }, { offerAnswer: "accepted" }]) {
      expect((await mcp({ notes: "must not stick", ...args })).error, JSON.stringify(args)).toBeTruthy();
    }
    expect(stored()).toMatchObject({ offerEur: 280000, offerAnswer: "countered", notes: "" });
    expect(await mcp({ offerEur: null, offerMadeOn: null, offerAnswer: null, counterEur: null, passReason: null })).toMatchObject({
      offer: null,
      passReason: null,
    });
    await app.close();
  });

  it("accepts the status won and leaves the stored one for an unknown status", async () => {
    const { app, patch, stored } = await setup();
    expect((await patch({ status: "won" })).json()).toMatchObject({ status: "won", agreedPriceEur: null, agreedOn: null });
    expect((await patch({ status: "sold" })).json()).toMatchObject({ status: "won" });
    expect(stored().status).toBe("won");
    await app.close();
  });

  it.each(["sale", "rent"])("checks the agreed price and date, keeps them on a re-save and clears them (%s)", async (listingKind) => {
    const { app, payload, patch, stored } = await setup({ listingKind });
    const bad: object[] = [
      ...[0, -1, 1.5, "280000", true].map((agreedPriceEur) => ({ agreedPriceEur })),
      ...["2030-02-30", "01.03.2030", "", 20300301].map((agreedOn) => ({ agreedOn })),
    ];
    for (const body of bad) {
      expect((await patch({ notes: "must not stick", ...body })).statusCode, JSON.stringify(body)).toBe(400);
    }
    expect(stored()).toMatchObject({ agreedPriceEur: null, agreedOn: null, notes: "" });

    const agreed = { agreedPriceEur: 285000, agreedOn: "2030-03-05" };
    expect((await patch({ status: "won", ...agreed })).json()).toMatchObject(agreed);
    const resaved = await app.inject({ method: "POST", url: "/listings", headers, payload: { ...payload, priceEur: 299000 } });
    expect(resaved.json()).toMatchObject({ status: "won", ...agreed });
    expect((await patch({ agreedPriceEur: null, agreedOn: null })).json()).toMatchObject({
      status: "won",
      agreedPriceEur: null,
      agreedOn: null,
    });
    await app.close();
  });

  it("is refused without the token, and with none configured", async () => {
    const { app, id, stored } = await setup();
    const payload = { offerEur: 280000 };
    const anonymous = await app.inject({ method: "PATCH", url: `/listings/${id}`, payload });
    expect(anonymous.statusCode).toBe(401);
    const wrong = await app.inject({ method: "PATCH", url: `/listings/${id}`, headers: { authorization: "Bearer nope" }, payload });
    expect(wrong.statusCode).toBe(401);
    expect(stored().offerEur).toBeNull();
    await app.close();

    delete process.env.INGEST_TOKEN;
    const closed = await buildApp();
    const response = await closed.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload });
    expect(response.statusCode).toBe(503);
    await closed.close();
  });
});
