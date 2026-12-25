import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { checklistItems } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

type Item = { id: string | null; key: string | null; group: string; text: string; state: string; note: string };

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  const externalId = crypto.randomUUID();
  const payload = {
    source: "immowelt", title: "Flat to view", priceEur: 300000, livingAreaM2: 80, city: "Ingolstadt",
    propertyType: "apartment", listingKind: "sale", externalId, sourceUrl: `https://www.immowelt.de/expose/${externalId}`,
  };
  const id = (await app.inject({ method: "POST", url: "/listings", headers, payload })).json().id as string;
  const base = `/listings/${id}/checklist`;
  const list = async () => (await app.inject({ method: "GET", url: base, headers })).json().items as Item[];
  const put = (key: string, body: object) => app.inject({ method: "PUT", url: `${base}/${key}`, headers, payload: body });
  return { app, id, base, payload, list, put };
}

describe("viewing checklist routes", () => {
  clearIngestTokenAfterEach();

  it("lists the questions and stores only the touched ones", async () => {
    const { app, id, list, put } = await setup();
    const stored = () => app.db.select().from(checklistItems).where(eq(checklistItems.listingId, id)).all();
    const items = await list();
    expect(items.find((item) => item.key === "apartment.minutes")).toMatchObject({ id: null, state: "open" });
    expect(items.map((item) => item.key)).toContain("missing.energy_certificate");
    expect(stored()).toEqual([]);

    const first = await put("all.noise", { state: "problem" });
    expect(first.statusCode).toBe(200);
    const second = await put("all.noise", { note: "Tram outside" });
    expect(second.json()).toMatchObject({ id: first.json().id, state: "problem", note: "Tram outside" });
    expect(stored()).toHaveLength(1);
    expect((await list()).find((item) => item.key === "all.noise")).toMatchObject({ state: "problem", note: "Tram outside" });
    await app.close();
  });

  it("adds, changes and deletes entries of one's own", async () => {
    const { app, base, list, put } = await setup();
    const created = await app.inject({ method: "POST", url: base, headers, payload: { text: "Measure the hall" } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ key: null, group: "own", text: "Measure the hall", state: "open" });
    const url = `${base}/${created.json().id}`;
    const changed = await app.inject({ method: "PATCH", url, headers, payload: { state: "ok", note: "2.10 m" } });
    expect(changed.json()).toMatchObject({ state: "ok", note: "2.10 m", text: "Measure the hall" });
    expect((await list()).at(-1)).toMatchObject({ text: "Measure the hall", state: "ok" });
    expect((await app.inject({ method: "DELETE", url, headers })).json()).toEqual({ deleted: true });
    expect((await list()).some((item) => item.group === "own")).toBe(false);

    // A standard question's row is not an own entry.
    const answered = (await put("all.light", { state: "ok" })).json();
    for (const method of ["PATCH", "DELETE"] as const) {
      const response = await app.inject({ method, url: `${base}/${answered.id}`, headers, payload: { state: "open" } });
      expect(response.statusCode).toBe(404);
    }
    await app.close();
  });

  it("keeps an answer through a re-save and a changed type, and removes it with the listing", async () => {
    const { app, id, payload, list, put } = await setup();
    await put("apartment.reserve", { state: "ok", note: "Good" });
    await app.inject({ method: "POST", url: "/listings", headers, payload });
    await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload: { propertyType: "house" } });
    const items = await list();
    expect(items.find((item) => item.key === "apartment.reserve")).toMatchObject({ state: "ok", note: "Good" });
    expect(items.some((item) => item.key === "apartment.minutes")).toBe(false);
    expect(items.some((item) => item.key === "house.roof")).toBe(true);

    await app.inject({ method: "DELETE", url: `/listings/${id}`, headers });
    expect(app.db.select().from(checklistItems).where(eq(checklistItems.listingId, id)).all()).toEqual([]);
    await app.close();
  });

  it("answers 400 and 404 and stores nothing", async () => {
    const { app, id, base, put } = await setup();
    expect((await put("house.pool", { state: "ok" })).statusCode).toBe(400);
    expect((await put("all.noise", { state: "maybe" })).statusCode).toBe(400);
    expect((await put("all.noise", { note: "x".repeat(501) })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: base, headers, payload: { note: "no text" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "PATCH", url: `${base}/nothing`, headers, payload: { state: "ok" } })).statusCode).toBe(404);
    const own = (await app.inject({ method: "POST", url: base, headers, payload: { text: "Hall" } })).json();
    expect((await app.inject({ method: "PATCH", url: `${base}/${own.id}`, headers, payload: { state: "maybe" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: base, headers, payload: { text: 5 } })).statusCode).toBe(400);
    await app.inject({ method: "DELETE", url: `${base}/${own.id}`, headers });
    const gone = "/listings/nothing/checklist";
    for (const [method, url] of [["GET", gone], ["PUT", `${gone}/all.noise`], ["POST", gone]] as const) {
      const response = await app.inject({ method, url, headers, ...(method === "GET" ? {} : { payload: { state: "ok" } }) });
      expect(response.statusCode, method).toBe(404);
    }
    expect(app.db.select().from(checklistItems).where(eq(checklistItems.listingId, id)).all()).toEqual([]);
    await app.close();
  });

  it("guards every route: 401 without the token, 503 without a configured one", async () => {
    const { app, base } = await setup();
    const routes = [
      ["GET", base], ["PUT", `${base}/all.noise`], ["POST", base], ["PATCH", `${base}/x`], ["DELETE", `${base}/x`],
    ] as const;
    for (const [method, url] of routes) {
      expect((await app.inject({ method, url })).statusCode, `${method} ${url}`).toBe(401);
    }
    app.config.INGEST_TOKEN = "";
    for (const [method, url] of routes) {
      expect((await app.inject({ method, url, headers })).statusCode, `${method} ${url}`).toBe(503);
    }
    await app.close();
  });
});
