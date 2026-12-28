import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { checklistItems } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };
type App = Awaited<ReturnType<typeof buildApp>>;
type Item = { id: string | null; key: string | null; text: string; state: string; note: string };

async function save(app: App): Promise<string> {
  const externalId = crypto.randomUUID();
  const payload = {
    v: 1, source: "manual", externalId, sourceUrl: `https://example.org/expose/${externalId}`,
    title: "House to view", priceEur: 300000, livingAreaM2: 100, city: "Leipzig", propertyType: "house",
  };
  return (await app.inject({ method: "POST", url: "/listings", headers, payload })).json().id;
}

describe("PATCH /listings/:id/checklist", () => {
  let app: App;
  let id: string;
  const stored = () => app.db.select().from(checklistItems).where(eq(checklistItems.listingId, id)).all();
  const patch = (body: object, listing = id) => app.inject({ method: "PATCH", url: `/listings/${listing}/checklist`, headers, payload: body });
  const add = async (listing: string, text: string) =>
    (await app.inject({ method: "POST", url: `/listings/${listing}/checklist`, headers, payload: { text } })).json().id as string;

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
    id = await save(app);
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
  });

  it("answers, adds and removes in one request and returns the whole checklist", async () => {
    const own = await add(id, "Measure the hall");
    const gone = await add(id, "Ask about the shed");
    await app.inject({ method: "PUT", url: `/listings/${id}/checklist/house.roof`, headers, payload: { note: "Redone in 2015" } });
    const res = await patch({
      answers: [{ key: "house.roof", state: "ok" }, { key: "house.cellar_walls", state: "problem", note: "Damp" }, { id: own, note: "2.10 m" }],
      add: [{ text: " Meter cupboard " }, { text: "Garden gate", state: "ok", note: "new" }],
      remove: [gone],
    });
    expect(res.statusCode).toBe(200);
    const { items, added } = res.json() as { items: Item[]; added: string[] };
    const byKey = (key: string) => items.find((item) => item.key === key);
    expect(byKey("house.roof")).toMatchObject({ state: "ok", note: "Redone in 2015" });
    expect(byKey("house.cellar_walls")).toMatchObject({ state: "problem", note: "Damp" });
    expect(items.filter((item) => item.key === null).map((item) => item.text)).toEqual(["Measure the hall", "Meter cupboard", "Garden gate"]);
    expect(added.map((entry) => items.find((item) => item.id === entry)?.text)).toEqual(["Meter cupboard", "Garden gate"]);
    expect(items.find((item) => item.id === own)).toMatchObject({ note: "2.10 m", state: "open" });
    expect((await app.inject({ method: "GET", url: `/listings/${id}/checklist`, headers })).json().items).toEqual(items);
  });

  it("writes nothing when one entry is bad, and names it", async () => {
    const other = await save(app);
    const foreign = await add(other, "Elsewhere");
    await app.inject({ method: "PUT", url: `/listings/${id}/checklist/all.light`, headers, payload: { state: "ok" } });
    const standard = stored()[0].id;
    const before = stored();
    const good = { key: "house.roof", state: "ok" };
    const cases: [object, string][] = [
      [{ answers: [good, { key: "house.rooof", state: "ok" }] }, "house.rooof"],
      [{ answers: [good, { id: foreign, state: "ok" }] }, foreign],
      [{ answers: [good], remove: [foreign] }, foreign],
      [{ answers: [good], remove: [standard] }, standard],
      [{ answers: [good, { key: "all.noise" }] }, "all.noise"],
      [{ answers: [good, { key: "all.noise", state: "fine" }] }, "all.noise"],
      [{ answers: [good, { key: "all.noise", notes: "x", state: "ok" }] }, "notes"],
      [{ answers: [good, { key: "all.noise", id: foreign, state: "ok" }] }, "either a key or an id"],
      [{ answers: [good], add: [{ state: "ok" }] }, "needs a text"],
      [{ answers: [good], add: [{ text: " " }] }, "text must be"],
      [{ answers: [good], extra: [] }, "extra"],
      [{}, "Nothing to change"],
      [{ answers: [{ key: null, state: "ok" }] }, "either a key or an id"],
      [{ answers: [{ id: null, state: "ok" }] }, "either a key or an id"],
    ];
    for (const [body, named] of cases) {
      const res = await patch(body);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toContain(named);
    }
    expect(stored()).toEqual(before);
  });

  it("reads a null key or id as not sent", async () => {
    const res = await patch({ answers: [{ key: "house.roof", id: null, state: "ok" }] });
    expect(res.statusCode).toBe(200);
  });

  it("takes at most 50 entries in all", async () => {
    const entries = (count: number) => Array.from({ length: count }, (_, i) => ({ text: `Entry ${i}` }));
    const over = await patch({ answers: [{ key: "house.roof", state: "ok" }], add: entries(50) });
    expect(over.statusCode).toBe(400);
    expect(over.json().error).toContain("50");
    expect(stored()).toEqual([]);
    expect((await patch({ add: entries(50) })).statusCode).toBe(200);
  });

  it("answers 404 for an unknown listing and 401 without the token", async () => {
    expect((await patch({ add: [{ text: "x" }] }, "nope")).statusCode).toBe(404);
    const res = await app.inject({ method: "PATCH", url: `/listings/${id}/checklist`, payload: { add: [{ text: "x" }] } });
    expect(res.statusCode).toBe(401);
  });
});
