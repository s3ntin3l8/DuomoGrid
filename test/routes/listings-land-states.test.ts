import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listings } from "../../src/db/schema.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const BERLIN = `Results for FeatureType 'brw2026:brw2026_vector':
--------------------------------------------
bezirk = Mitte
brw = 1100.0
nutzung = W - Wohngebiet
stichtag = 2026-01-01
brwid = 1
--------------------------------------------
`;

const headers = { authorization: "Bearer test-token" };

function payload(externalId: string, city: string, state: string) {
  return {
    v: 1,
    source: "immobilienscout24",
    sourceUrl: `https://www.immobilienscout24.de/expose/${externalId}`,
    externalId,
    title: "Invented apartment",
    priceEur: 400000,
    livingAreaM2: 80,
    city,
    state,
    propertyType: "apartment",
    listingKind: "sale",
    latitude: "52.5",
    longitude: "13.4",
  };
}

describe("land values by state", () => {
  clearIngestTokenAfterEach();

  it("asks only the listing's own service, and again when the cache is from another one", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const realFetch = globalThis.fetch;
    const hosts: string[] = [];
    let body = BERLIN;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      hosts.push(new URL(String(input)).host);
      return new Response(body, { status: 200 });
    }) as typeof fetch;
    const create = async (externalId: string, city: string, state: string) => {
      const created = await app.inject({ method: "POST", url: "/listings", headers, payload: payload(externalId, city, state) });
      return created.json().id as string;
    };
    const detail = async (id: string) => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
    try {
      const berlin = await create("701", "Berlin", "BE");
      const munich = await create("702", "München", "BY");
      const hamburg = await create("703", "Hamburg", "HH");
      // Rows as the Bavaria-only server left them.
      app.db.update(listings).set({ brwStatus: "none" }).where(eq(listings.id, berlin)).run();
      app.db
        .update(listings)
        .set({ brwStatus: "published", brwZone: "Zone", brwEurPerM2: 2000 })
        .where(eq(listings.id, munich))
        .run();

      const listed = (await app.inject({ method: "GET", url: "/listings", headers })).json();
      expect(listed.find((row: { id: string }) => row.id === berlin).bodenrichtwert.status).toBe("unknown");
      expect(hosts).toEqual([]);

      expect((await detail(munich)).bodenrichtwert.eurPerM2).toBe(2000);
      expect(await detail(hamburg)).toMatchObject({ bodenrichtwert: { status: "none" }, bodenrichtwertService: null });
      expect(hosts).toEqual([]);

      body = "<html>maintenance</html>";
      expect((await detail(berlin)).bodenrichtwert.status).toBe("unknown");
      expect(app.db.select().from(listings).where(eq(listings.id, berlin)).all()[0]?.brwSource).toBeNull();
      expect(hosts).toEqual(["gdi.berlin.de"]);

      // A corrected state is another service, so the failure above does not hold it back.
      body = "no features were found";
      await app.inject({ method: "PATCH", url: `/listings/${berlin}`, headers, payload: { state: "HH" } });
      expect((await detail(berlin)).bodenrichtwert.status).toBe("none");
      expect(hosts).toHaveLength(1);

      body = BERLIN;
      await app.inject({ method: "PATCH", url: `/listings/${munich}`, headers, payload: { state: "BE" } });
      const moved = await detail(munich);
      expect(moved.bodenrichtwert).toMatchObject({ status: "published", eurPerM2: 1100 });
      expect(moved.bodenrichtwertService).toEqual({ name: "Geoportal Berlin", attribution: null });
      await detail(munich);
      expect(hosts).toEqual(["gdi.berlin.de", "gdi.berlin.de"]);
    } finally {
      globalThis.fetch = realFetch;
      await app.close();
    }
  });
});
