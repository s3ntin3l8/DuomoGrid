import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };

function home(externalId: string, propertyType: "house" | "multi") {
  return {
    v: 1,
    source: "immobilienscout24",
    sourceUrl: `https://www.immobilienscout24.de/expose/${externalId}`,
    externalId,
    title: "Invented home",
    priceEur: 400000,
    livingAreaM2: 140,
    city: "Leipzig",
    state: "SN",
    propertyType,
    listingKind: "sale",
  };
}

describe("district sale band by house kind and size", () => {
  clearIngestTokenAfterEach();

  it("changes the band and the comparison value, not the flags, score or verdict", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    try {
      const created = await app.inject({ method: "POST", url: "/listings", headers, payload: home("bands-1", "house") });
      expect(created.statusCode).toBe(201);
      const url = `/listings/${created.json().id as string}`;
      const before = (await app.inject({ method: "GET", url, headers })).json();
      expect(before.districtSaleBand).toMatchObject({ group: "detached", band: "3000 bis unter 3500" });
      expect(before.valuation.comparison.value).toEqual({ low: 420000, high: 490000 });

      const patched = await app.inject({ method: "PATCH", url, headers, payload: { valuation: { kind: "middle" } } });
      expect(patched.statusCode).toBe(200);
      const after = patched.json();
      expect(after.districtSaleBand).toMatchObject({ group: "terraced", band: "2500 bis unter 3000" });
      expect(after.valuation.comparison.band).toEqual(after.districtSaleBand);
      expect(after.valuation.comparison.value).toEqual({ low: 350000, high: 420000 });
      expect(after.analysis.flags).toEqual(before.analysis.flags);
      expect(after.analysis.score).toBe(before.analysis.score);
      expect(after.analysis.verdict).toBe(before.analysis.verdict);
      expect(after.maxOffer).toEqual(before.maxOffer);
      // The flag stays on the detached band and says so.
      const flag = after.analysis.flags.find((item: { title: string }) => item.title === "Below the district sale band");
      expect(flag.detail).toContain("detached one- and two-family houses");
    } finally {
      await app.close();
    }
  });

  it("shows a multi-family band only with a stated number of homes, and never flags it", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    try {
      const created = await app.inject({ method: "POST", url: "/listings", headers, payload: home("bands-2", "multi") });
      expect(created.statusCode).toBe(201);
      expect(created.json().districtSaleBand).toBeNull();
      const url = `/listings/${created.json().id as string}`;
      const patched = await app.inject({ method: "PATCH", url, headers, payload: { valuation: { homes: 4 } } });
      const after = patched.json();
      expect(after.districtSaleBand).toMatchObject({ kind: "multi", group: "smallMulti", band: "1400 bis unter 1750" });
      expect(after.valuation.comparison.value).toEqual({ low: 196000, high: 245000 });
      expect(after.analysis.flags).toEqual(created.json().analysis.flags);
      expect(after.analysis.score).toBe(created.json().analysis.score);
    } finally {
      await app.close();
    }
  });
});
