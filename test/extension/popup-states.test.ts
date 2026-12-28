import fs from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import { i18n } from "./i18n-stub.js";

type ExtractGlobals = typeof globalThis & {
  duomoExtract: (doc: unknown, href: string) => { ok: boolean; listing: Record<string, unknown>; reason?: string };
  duomoExtractArea: (doc: unknown, href: string) => { ok: boolean; listings: unknown[] };
};

const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const PAGE = "https://www.immobilienscout24.de/expose/1";
const AREA = "https://www.baupilot.com/beispieldorf/am-musterhang";
const LISTING = {
  source: "immoscout24",
  externalId: "1",
  sourceUrl: PAGE,
  title: "Helle 3-Zimmer-Wohnung mit Balkon",
  listingKind: "buy",
  propertyType: "apartment",
  priceEur: 289000,
  livingAreaM2: 78,
  rooms: 3,
  energyClass: "B",
  images: [
    { url: "https://img.example/1.jpg", kind: "photo" },
    { url: "https://img.example/2.jpg", kind: "photo" },
    { url: "https://img.example/plan.jpg", kind: "floorplan" },
  ],
};
const STORED = {
  id: "abc-1",
  listing: { source: "immoscout24", externalId: "1", sourceUrl: PAGE, priceEur: 299000 },
  priceHistory: { points: [{ priceEur: 299000, at: "2020-11-07T10:00:00.000Z", source: "saved" }] },
};
const SAVED = { created: true, id: "abc-1", analysis: { score: 72, monthlyTotal: 1623 } };

const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

type Server = { list?: unknown; budget?: number | null; post?: () => Promise<Response> };
type Browser = {
  sync?: Record<string, string>;
  tabs?: { id?: number; url: string }[];
  read?: () => Promise<unknown>;
  script?: (injection: { func?: unknown; world?: string }) => Promise<{ result?: unknown }[]>;
};

describe("the popup's states", () => {
  let doc: Document;
  let fetched: ReturnType<typeof vi.fn>;
  let created: ReturnType<typeof vi.fn>;

  async function open(extracted: unknown, server: Server = {}, url = PAGE, browser: Browser = {}) {
    vi.resetModules();
    doc = new JSDOM(read("../../extension/popup.html")).window.document;
    created = vi.fn(async () => ({}));
    fetched = vi.fn(async (target: string, init: RequestInit = {}) => {
      if (init.method === "POST") return (server.post ?? (async () => reply(201, SAVED)))();
      if (target.endsWith("/assumptions")) return reply(200, { assumptions: { monthlyBudgetEur: server.budget ?? null } });
      return reply(200, server.list ?? []);
    });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("fetch", fetched);
    vi.stubGlobal("chrome", {
      i18n: i18n(),
      storage: {
        sync: {
          get: async () => browser.sync ?? { apiUrl: "https://desk.example.home", ingestToken: "secret" },
          set: async () => {},
        },
        local: { get: async () => ({ updateCheck: { checkedAt: Date.now(), tag: "v0.0.1" } }) },
      },
      runtime: { getManifest: () => ({ version: "0.0.1" }) },
      tabs: {
        query: async () => browser.tabs ?? [{ id: 1, url }],
        sendMessage: browser.read ?? (async () => extracted),
        create: created,
      },
      scripting: {
        executeScript: browser.script ?? (async ({ func }: { func?: unknown }) => [{ result: func ? extracted : undefined }]),
      },
    });
    await import("../../extension/popup.js");
    await vi.waitFor(() => expect(text("#status")).not.toBe("Reading this page…"));
  }

  const element = <T extends HTMLElement = HTMLElement>(selector: string) => doc.querySelector<T>(selector)!;
  const text = (selector: string) => element(selector).textContent;
  const shown = () => ["#send", "#open", "#check"].filter((id) => !element(id).hidden).map((id) => text(id));
  const posted = () =>
    fetched.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === "POST").map(([, init]) => (init as RequestInit).body as string);

  afterEach(() => vi.unstubAllGlobals());

  it("is ready: the listing, what was found and one button", async () => {
    await open({ ok: true, listing: LISTING });
    expect(text("#host")).toBe("desk.example.home");
    expect(text("#title")).toBe("Helle 3-Zimmer-Wohnung mit Balkon");
    expect(text("#meta")).toBe("Buy · €289,000 · 78 m² · 3 rooms");
    expect(element("#thumb").getAttribute("src")).toBe("https://img.example/1.jpg");
    expect(text("#found")).toBe("Found 2 photos, 1 floor plan and the energy certificate.");
    expect(shown()).toEqual(["Save to your shortlist"]);
    expect(element<HTMLDetailsElement>("#manual").open).toBe(false);
    expect(posted()).toEqual([]);
  });

  it("is saved: score, monthly cost, distance to the limit and the desk", async () => {
    await open({ ok: true, listing: LISTING }, { budget: 1650 });
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toBe("✓ Saved. Score 72 · €1,623 a month · €27 under your limit"));
    expect(shown()).toEqual(["Open in the desk"]);
    expect(element("#found").hidden).toBe(true);
    element("#open").click();
    await vi.waitFor(() => expect(created).toHaveBeenCalledWith({ url: "https://desk.example.home/#/listing/abc-1" }));
  });

  it("checks the limit with the owner's share of a multi-family house, and shows the whole cost", async () => {
    await open(
      { ok: true, listing: LISTING },
      {
        budget: 2200,
        post: async () => reply(201, { created: true, id: "abc-1", analysis: { score: 60, monthlyTotal: 6167, monthlyOwnShareEur: 0 } }),
      },
    );
    element<HTMLButtonElement>("#send").click();
    await vi.waitFor(() => expect(text("#status")).toBe("✓ Saved. Score 60 · €6,167 a month · €2,200 under your limit"));
  });

  it("says when the cost is over the limit, and gives a rental no score", async () => {
    await open(
      { ok: true, listing: { ...LISTING, listingKind: "rent", priceEur: 900 } },
      { budget: 800, post: async () => reply(200, { created: false, id: "abc-1", analysis: { score: null, monthlyTotal: 1000 } }) },
    );
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toBe("✓ Updated. Not scored · €1,000 a month · €200 over your limit"));
  });

  it("was saved before at another price: says both and offers the update", async () => {
    await open({ ok: true, listing: LISTING }, { list: [STORED], post: async () => reply(200, { ...SAVED, created: false }) });
    await vi.waitFor(() => expect(text("#send")).toBe("Update it"));
    expect(text("#status")).toBe("In your shortlist since 7 November 2020. The price is now €289,000, it was €299,000.");
    expect(shown()).toEqual(["Update it", "Open in the desk"]);
    expect(element("#found").hidden).toBe(true);
    expect(posted()).toEqual([]);
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toContain("✓ Updated."));
    expect(posted()).toEqual([JSON.stringify(LISTING)]);
  });

  it("stays ready when the stored price is the same", async () => {
    await open({ ok: true, listing: LISTING }, { list: [{ ...STORED, listing: { ...STORED.listing, priceEur: 289000 } }] });
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(1));
    expect(shown()).toEqual(["Save to your shortlist"]);
  });

  it("is not an exposé: says what can be saved", async () => {
    await open({ ok: false, reason: "Not a listing." }, {}, "https://www.immobilienscout24.de/Suche");
    expect(text("#status")).toContain("Nothing to save on this page.");
    expect(text("#status")).toContain("Open a single listing on ImmoScout24, Immowelt or baupilot.com.");
    expect(element("#card").hidden).toBe(true);
    expect(shown()).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("cannot reach the server: the error, a retry and the settings", async () => {
    let online = false;
    await open({ ok: true, listing: LISTING }, { post: async () => (online ? reply(201, SAVED) : Promise.reject(new TypeError("offline"))) });
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toBe("Could not reach your server. Nothing was saved."));
    expect(shown()).toEqual(["Try again", "Check address and token"]);
    expect(element("#found").hidden).toBe(true);
    element("#check").click();
    expect(element<HTMLDetailsElement>("#manual").open).toBe(true);
    online = true;
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toContain("✓ Saved."));
    expect(posted()).toHaveLength(2);
  });

  const change = (selector: string, value: string) => {
    element<HTMLInputElement>(selector).value = value;
    element(selector).dispatchEvent(new doc.defaultView!.Event("change"));
  };

  it("has nothing to save without a tab", async () => {
    await open(null, {}, PAGE, { tabs: [] });
    expect(text("#status")).toContain("Nothing to save on this page.");
    expect(shown()).toEqual([]);
  });

  it.each([
    ["refuses", async () => [{ result: { ok: false, reason: "No plots are available." } }], "No plots are available."],
    ["cannot be injected into", () => Promise.reject(new Error("no access")), "Reload it, then open the popup again."],
  ])("says so when a development area page %s", async (_name, script, message) => {
    await open(null, {}, AREA, { script });
    expect(text("#status")).toContain(message);
    expect(shown()).toEqual([]);
  });

  it("says so when an exposé cannot be read", async () => {
    const fail = () => Promise.reject(new Error("no access"));
    await open(null, {}, PAGE, { read: fail, script: fail });
    expect(text("#status")).toContain("This page cannot be read. Open one listing on");
    expect(shown()).toEqual([]);
  });

  it("asks for the address and the token before it sends anything", async () => {
    await open({ ok: true, listing: LISTING }, {}, PAGE, { sync: {} });
    element<HTMLInputElement>("#url").value = "desk.example.home";
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toBe("Enter the server URL, including http:// or https://."));
    element<HTMLInputElement>("#url").value = "https://desk.example.home";
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toBe("Enter the ingest token from the server."));
    expect(element<HTMLDetailsElement>("#manual").open).toBe(true);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("looks the listing up again when the address or the token changes", async () => {
    // Matched by its address alone: the stored listing carries no external id.
    const stored = { ...STORED, listing: { sourceUrl: PAGE, priceEur: 299000 } };
    await open({ ok: true, listing: LISTING }, { list: [stored] });
    await vi.waitFor(() => expect(text("#send")).toBe("Update it"));
    change("#url", "https://other.example.home/");
    await vi.waitFor(() => expect(text("#host")).toBe("other.example.home"));
    await vi.waitFor(() => expect(fetched).toHaveBeenLastCalledWith("https://other.example.home/listings", expect.anything()));
    await vi.waitFor(() => expect(text("#send")).toBe("Update it"));
    change("#token", "");
    await vi.waitFor(() => expect(text("#send")).toBe("Save to your shortlist"));
    expect(text("#host")).toBe("");
  });

  it("stays ready when the lookup cannot reach the server", async () => {
    await open({ ok: true, listing: LISTING });
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(1));
    fetched.mockRejectedValue(new TypeError("offline"));
    change("#token", "other");
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(2));
    expect(shown()).toEqual(["Save to your shortlist"]);
    expect(text("#status")).toBe("");
  });

  it("pairs with the open desk and shows its host", async () => {
    const script = async () => [{ result: { ok: true, ingestToken: "paired-token" } }];
    await open({ ok: true, listing: LISTING }, {}, "https://paired.example.home/", { sync: {}, script });
    element("#pair").click();
    await vi.waitFor(() => expect(text("#status")).toBe("Paired."));
    expect(text("#host")).toBe("paired.example.home");
    expect(element<HTMLInputElement>("#token").value).toBe("paired-token");
    expect(element<HTMLDetailsElement>("#manual").open).toBe(false);
  });

  it("hides a thumbnail that does not load", async () => {
    await open({ ok: true, listing: LISTING });
    element("#thumb").dispatchEvent(new doc.defaultView!.Event("error"));
    expect(element("#thumb").hidden).toBe(true);
  });

  it("names the missing figure when only the certificate's type was found", async () => {
    await open({ ok: true, listing: { ...LISTING, energyClass: null, energyKwh: null, energyCert: "bedarf" } });
    expect(text("#found")).toBe(
      "Found 2 photos, 1 floor plan and the energy certificate. Not detected: energy class or consumption.",
    );
  });

  // jsdom has no Tab traversal: a button is in the Tab order when it takes focus and nothing removes it.
  const expectReachable = () => {
    const buttons = [...doc.querySelectorAll<HTMLButtonElement>(".actions > button, #manual[open] > button")].filter(
      (button) => !button.hidden && !button.disabled,
    );
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      button.focus();
      expect(doc.activeElement).toBe(button);
      expect(button.tabIndex).toBe(0);
      expect(button.closest("[hidden], [inert]")).toBeNull();
    }
  };

  it("keeps every button reachable with Tab, with a visible focus ring", async () => {
    let online = false;
    await open({ ok: true, listing: LISTING }, { post: async () => (online ? reply(201, SAVED) : Promise.reject(new TypeError("offline"))) });
    element<HTMLDetailsElement>("#manual").open = true;
    expectReachable();
    element("#send").click();
    await vi.waitFor(() => expect(text("#send")).toBe("Try again"));
    expectReachable();
    online = true;
    element("#send").click();
    await vi.waitFor(() => expect(text("#status")).toContain("✓ Saved."));
    expectReachable();
    const css = read("../../extension/popup.css");
    expect(css).toMatch(/:focus-visible\s*{\s*outline: 2px solid var\(--ink\);/);
    expect(css).not.toMatch(/outline:\s*(none|0)/);
    expect(css).not.toMatch(/visibility:\s*hidden|pointer-events:\s*none/);
  });

  describe("the request body of a save, for every fixture", () => {
    beforeAll(async () => {
      await import("../../extension/extract.js");
    });

    const fixtures = fs.readdirSync(new URL("./fixtures/", import.meta.url)).filter((name) => name.endsWith(".html"));
    const hrefOf = (name: string) =>
      name.includes("baupilot-area")
        ? AREA
        : name.includes("baupilot")
          ? `${AREA}/bauplatz-1`
          : name.includes("immowelt")
            ? "https://www.immowelt.de/expose/abc123"
            : PAGE;

    it.each(fixtures)("is the extraction, byte for byte: %s", async (name) => {
      const href = hrefOf(name);
      const page = new JSDOM(read(`./fixtures/${name}`), { url: href }).window.document;
      const globals = globalThis as ExtractGlobals;
      const extracted = href === AREA ? globals.duomoExtractArea(page, href) : globals.duomoExtract(page, href);
      // A bot-check page and a gone listing have nothing to save, so there is no body to compare.
      if (!extracted.ok) {
        expect(name).toMatch(/interstitial|deactivated|deleted/);
        return;
      }
      const expected = "listings" in extracted ? extracted.listings.map((item) => JSON.stringify(item)) : [JSON.stringify(extracted.listing)];
      await open(extracted, {}, href);
      element("#send").click();
      await vi.waitFor(() => expect(posted()).toHaveLength(expected.length));
      expect(posted()).toEqual(expected);
    });
  });
});
