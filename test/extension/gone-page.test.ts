import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

type Result = { ok: boolean; offline?: boolean; reason?: string; source?: string; externalId?: string; sourceUrl?: string };
type Extract = (doc: Document, href: string) => Result & { listing?: Record<string, unknown> };

const HREF = "https://www.immobilienscout24.de/expose/100000001?referrer=x";
const fixture = (name: string) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const GONE = {
  ok: false,
  offline: true,
  reason: "The portal says this listing is no longer online.",
  source: "immobilienscout24",
  externalId: "100000001",
  sourceUrl: HREF,
};

describe("a listing the portal says is gone", () => {
  let extract: Extract;
  const read = (html: string, href = HREF) => extract(new JSDOM(html).window.document, href);

  beforeAll(async () => {
    await import("../../extension/extract.js");
    extract = (globalThis as typeof globalThis & { duomoExtract: Extract }).duomoExtract;
  });

  it("is reported for a deactivated exposé, although its price, area and rooms are on it", () => {
    expect(read(fixture("synthetic-is24-deactivated.html"))).toEqual(GONE);
  });

  it("extracts the same page as before when it is not deactivated", () => {
    const live = fixture("synthetic-is24-deactivated.html").replace("isDeactivated: true", "isDeactivated: false");
    expect(read(live)).toMatchObject({ ok: true, listing: { priceEur: 300000, livingAreaM2: 80.5, rooms: 3 } });
  });

  it("is reported for a deleted exposé", () => {
    expect(read(fixture("synthetic-is24-deleted.html"))).toEqual(GONE);
  });

  it.each([
    ["the bot check", fixture("synthetic-is24-interstitial.html")],
    ["a sign-in page", "<title>Anmelden</title><h1>Anmelden</h1><form><input type='password'></form>"],
    ["an empty page", ""],
    ["another status message", '<div class="status-message"><h3>Wartungsarbeiten</h3></div>'],
    ["the heading outside a status message", "<h3>Angebot nicht gefunden</h3>"],
  ])("is not read from %s", (_name, html) => {
    const result = read(html);
    expect(result.ok).toBe(false);
    expect(result.offline).toBeUndefined();
  });

  it("is not read from a results page", () => {
    const result = read(fixture("synthetic-is24-deleted.html"), "https://www.immobilienscout24.de/Suche/de/bayern/haus-kaufen");
    expect(result).toMatchObject({ ok: false });
    expect(result.offline).toBeUndefined();
  });

  it("is not recognised on Immowelt", () => {
    const result = read(fixture("synthetic-is24-deleted.html"), "https://www.immowelt.de/expose/abc");
    expect(result.offline).toBeUndefined();
  });
});
