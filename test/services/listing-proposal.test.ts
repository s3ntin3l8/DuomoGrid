import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { createProposalCollector, type ProposalCollector } from "../../src/services/listing-proposal.js";

const headers = { authorization: "Bearer test-token" };
type App = Awaited<ReturnType<typeof buildApp>>;
type Changes = Record<string, unknown>;

let app: App;

async function save(extra: Changes = {}): Promise<string> {
  const externalId = `collector-${Math.random()}`;
  const saved = await app.inject({
    method: "POST",
    url: "/listings",
    headers,
    payload: {
      v: 1,
      source: "manual",
      externalId,
      sourceUrl: `https://example.org/expose/${externalId}`,
      title: "Haus",
      priceEur: 300000,
      livingAreaM2: 100,
      propertyType: "house",
      city: "Leipzig",
      ...extra,
    },
  });
  return saved.json().id;
}

async function patch(id: string, payload: Changes) {
  const res = await app.inject({ method: "PATCH", url: `/listings/${id}`, headers, payload });
  expect(res.statusCode).toBe(200);
}

/** Sources every field of `changes`, the keys of `valuation` one by one. */
function proposal(id: string, changes: Changes) {
  const fields = Object.entries(changes).flatMap(([key, value]) =>
    key === "valuation" && value ? Object.keys(value).map((inner) => `valuation.${inner}`) : [key],
  );
  return { id, changes, sources: fields.map((field) => ({ field, source: "listing" })) };
}

function propose(collector: ProposalCollector, id: string, changes: Changes) {
  const result = collector.propose(proposal(id, changes));
  if (!result.ok) throw new Error(result.error);
  return result.fields;
}

const collect = () => createProposalCollector(app.db, null);

describe("proposal collector", () => {
  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
  });

  it("refuses arguments it cannot read", async () => {
    const id = await save();
    const collector = collect();
    const entry = (extra: Changes) => ({ id, changes: { rooms: 4 }, sources: [{ field: "rooms", source: "user", ...extra }] });
    const cases: [Changes, RegExp][] = [
      [{ changes: { rooms: 4 } }, /Listing "" not found/],
      [{ id: "nope", changes: { rooms: 4 } }, /not found/],
      [{ id }, /at least one field/],
      [{ id, changes: {} }, /at least one field/],
      [proposal(id, { notes: 1 }), /notes must be text/],
      [proposal(id, { clearPoint: "yes" }), /clearPoint must be/],
      [{ id, changes: { rooms: 4 } }, /sources must be a list/],
      [{ id, changes: { rooms: 4 }, sources: ["rooms"] }, /needs a field/],
      [{ id, changes: { rooms: 4 }, sources: [{ source: "user" }] }, /needs a field/],
      [entry({ source: "guess" }), /source of rooms must be one of/],
      [entry({ note: 3 }), /note on rooms/],
      [entry({ note: "x".repeat(201) }), /note on rooms/],
    ];
    for (const [args, error] of cases) {
      expect(collector.propose(args)).toEqual({ ok: false, error: expect.stringMatching(error) });
    }
    expect(collector.list()).toEqual([]);
    // A note may be left out.
    expect(collector.propose(entry({}))).toMatchObject({ ok: true, fields: [{ field: "rooms", note: "" }] });
  });

  it("proposes clearing all of the owner's figures only when there are some", async () => {
    const id = await save();
    expect(propose(collect(), id, { valuation: null })).toEqual([]);

    await patch(id, { valuation: { homes: 2 } });
    expect(propose(collect(), id, { valuation: null })).toMatchObject([{ field: "valuation", before: { homes: 2 }, after: null }]);
  });

  it("lists no proposal for figures already stored", async () => {
    const id = await save();
    await patch(id, { valuation: { homes: 2 } });
    const collector = collect();
    expect(propose(collector, id, { valuation: { homes: 2 } })).toEqual([]);
    expect(collector.list()).toEqual([]);
  });

  it("merges figures proposed after or before clearing them all", async () => {
    const id = await save();
    await patch(id, { valuation: { homes: 2, storeys: 2 } });

    const cleared = collect();
    propose(cleared, id, { valuation: null });
    propose(cleared, id, { valuation: { homes: 3 } });
    expect(cleared.list()[0].changes).toEqual({ valuation: { homes: 3, storeys: null } });

    const later = collect();
    propose(later, id, { rooms: 4 });
    propose(later, id, { valuation: { homes: 3 } });
    propose(later, id, { valuation: null });
    expect(later.list()).toHaveLength(1);
    expect(later.list()[0].changes).toEqual({ rooms: 4, valuation: null });
  });

  it("names units, the offline mark and a changed or cleared price", async () => {
    const id = await save({ propertyType: "multi" });
    const units = [{ label: "EG", areaM2: 60, coldRentEur: 500, vacant: false }];
    expect(propose(collect(), id, { units, offline: true, priceEur: null })).toMatchObject([
      { field: "units", before: [], after: units },
      { field: "offline", before: false, after: true },
      { field: "priceEur", before: 300000, after: null },
    ]);
    expect(propose(collect(), id, { units: [], offline: false, priceEur: 300000 })).toEqual([]);
  });

  it("takes both coordinates when the point moves, and clears only a point that is there", async () => {
    const id = await save();
    expect(propose(collect(), id, { clearPoint: true })).toEqual([]);

    await patch(id, { latitude: 51.3, longitude: 12.3 });
    expect(propose(collect(), id, { latitude: 51.3, longitude: 12.3 })).toEqual([]);
    expect(propose(collect(), id, { clearPoint: false })).toEqual([]);
    expect(propose(collect(), id, { clearPoint: true })).toMatchObject([{ field: "clearPoint", before: false, after: true }]);

    // Nearer than PATCH tells apart, so it is no move.
    expect(propose(collect(), id, { latitude: 51.3 + 1e-9, longitude: 12.3 })).toEqual([]);

    const moved = collect();
    propose(moved, id, { latitude: 51.3, longitude: 12.4 });
    expect(moved.list()[0].changes).toEqual({ latitude: 51.3, longitude: 12.4 });
    // The latitude stays as it was, so only the longitude is named.
    expect(moved.list()[0].fields).toMatchObject([{ field: "longitude", before: 12.3, after: 12.4 }]);
  });

  it("lets a later point or clearPoint replace the earlier one", async () => {
    const id = await save();
    await patch(id, { latitude: 51.3, longitude: 12.3 });
    const collector = collect();
    propose(collector, id, { latitude: 51.4, longitude: 12.4 });
    const first = collector.list()[0].id;
    propose(collector, id, { clearPoint: true });
    expect(collector.list()[0]).toMatchObject({ id: first, changes: { clearPoint: true } });
    propose(collector, id, { latitude: 51.5, longitude: 12.5 });
    expect(collector.list()[0].changes).toEqual({ latitude: 51.5, longitude: 12.5 });
    expect(app.db.select().from(listings).where(eq(listings.id, id)).all()[0].latitude).toBe(51.3);
  });
});
