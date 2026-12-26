/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import { mountDesk, resetDevice, run, unmountDesk } from "./desk-mount";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div className="fake-map" /> }));

/** Two saves of one flat, on a server that only keeps who is linked to whom. */
let links: Record<string, string | null>;
let dismissed: boolean;
let writes: string[];

function row(id: string, full: boolean) {
  const listing = {
    source: id === "a" ? "immobilienscout24" : "immowelt", sourceUrl: `https://example.test/${id}`, externalId: id,
    title: `Flat ${id}`, offer: "buy", priceEur: id === "a" ? 300000 : 303000, livingAreaM2: 80, rooms: 3, city: "Darmstadt",
    state: "HE", propertyType: "apartment", features: [], images: [], details: [], description: null, snippet: "",
  } as unknown as ListingInput;
  const other = id === "a" ? "b" : "a";
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", createdAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [],
    descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
    events: full ? [] : null, nextEvent: null, attachments: full ? [] : null, comments: full ? [] : null, commentCount: 0, reactions: [],
    priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
    duplicateOf: links[id] ?? null,
    duplicates: Object.keys(links).filter((key) => links[key] === id),
    duplicateCandidates: full && !dismissed && !links.a && !links.b ? [{ id: other, reasons: ["same area", "price 1 percent apart"] }] : full ? [] : null,
  };
}

beforeEach(() => {
  resetDevice();
  links = {};
  dismissed = false;
  writes = [];
  const market = { rates: null, energy: null, oil: null, note: null };
  const suggestions = { interest: null, notary: null, register: null, commission: null };
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const [, id] = /^\/listings\/(\w)/.exec(path) ?? [];
    const answer = (body: unknown) => new Response(JSON.stringify(body));
    if (init?.method === "PUT" && path.endsWith("/duplicate")) {
      writes.push(`${path} ${String(init.body)}`);
      links[id!] = (JSON.parse(String(init.body)) as { of: string | null }).of;
      return answer({});
    }
    if (path.endsWith("/duplicate/dismiss")) {
      writes.push(`${path} ${String(init?.body)}`);
      dismissed = true;
      return answer({});
    }
    if (path === "/listings") return answer([row("a", false), row("b", false)]);
    if (id) return answer(row(id, true));
    if (path === "/auth/session") return answer({ mode: "token" });
    if (path === "/assumptions") return answer({ assumptions: DEFAULT_ASSUMPTIONS, states: [], market, suggestions });
    if (path === "/people") return answer({ me: null, people: [], proxyLogin: null });
    if (path === "/places") return answer({ places: [] });
    return answer(path === "/ai/settings" ? { configured: false } : []);
  });
});

afterEach(() => {
  unmountDesk();
  vi.unstubAllGlobals();
});

const button = (text: string) => [...document.querySelectorAll("button")].find((found) => found.textContent === text)!;
const press = async (text: string) => {
  await run(() => button(text).click());
  await run();
};
const titles = () => [...document.querySelectorAll(".sl-title")].map((found) => found.textContent).sort();

describe("the same home in the desk", () => {
  it("links with the chosen main listing, hides the other from the list and undoes it", async () => {
    await mountDesk("#/listing/a");
    expect(document.body.textContent).toContain("This may be the same home as Flat b");
    expect(document.body.textContent).toContain("same area, price 1 percent apart");

    await press("Same home");
    await press("This one (ImmoScout24)");
    expect(writes).toEqual(['/listings/b/duplicate {"of":"a"}']);
    expect(document.body.textContent).toContain("Also on Immowelt");
    expect(document.body.textContent).toContain("303,000");
    expect(document.querySelector('.lp-duplicates a[href="#/listing/b"]')).not.toBeNull();

    await run(() => (window.location.hash = "#/"));
    await run();
    expect(titles()).toEqual(["Flat a"]);

    await run(() => (window.location.hash = "#/listing/a"));
    await run();
    await press("Undo link");
    expect(writes[1]).toBe('/listings/b/duplicate {"of":null}');
    expect(document.body.textContent).toContain("This may be the same home as Flat b");
  });

  it("can make the other one the main listing, which the linked one then names", async () => {
    await mountDesk("#/listing/a");
    await press("Same home");
    await press("The other one (Immowelt)");
    expect(writes).toEqual(['/listings/a/duplicate {"of":"b"}']);
    expect(document.body.textContent).toContain("Same home as the main listing");
    expect(button("Undo link")).toBeDefined();
  });

  it("drops a suggestion for different homes", async () => {
    await mountDesk("#/listing/a");
    await press("Different homes");
    expect(writes).toEqual(['/listings/a/duplicate/dismiss {"other":"b"}']);
    expect(document.querySelector(".lp-duplicates")).toBeNull();
  });
});
