import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import { i18n, messages } from "./i18n-stub.js";

const extension = new URL("../../extension/", import.meta.url);
const read = (path: string) => fs.readFileSync(new URL(path, extension), "utf8");
const PAGE = "https://www.immobilienscout24.de/expose/1";
const LISTING = { source: "immoscout24", externalId: "1", sourceUrl: PAGE, title: "Wohnung", priceEur: 289000, livingAreaM2: 78.5, rooms: 3 };
const STORED = {
  id: "abc-1",
  listing: { source: "immoscout24", externalId: "1", priceEur: 299000 },
  priceHistory: { points: [{ at: "2020-11-07T10:00:00.000Z", source: "saved" }] },
};

describe("the popup's messages", () => {
  const en = messages("en");
  const keys = Object.keys(en);

  it("has the same keys and placeholders in both languages", () => {
    const de = messages("de");
    expect(Object.keys(de).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(de[key]!.placeholders, key).toEqual(en[key]!.placeholders);
      const used = (text: string) => [...text.matchAll(/\$\w+\$/g)].map(([name]) => name).sort();
      expect(used(de[key]!.message), key).toEqual(used(en[key]!.message));
    }
  });

  it("has every key that the markup and the manifest name", () => {
    const marked = [...read("popup.html").matchAll(/data-i18n="([^"]*)"/g)].map((match) => match[1]!);
    const manifest = [...read("manifest.json").matchAll(/__MSG_(\w+)__/g)].map((match) => match[1]!);
    expect(marked.length).toBeGreaterThan(0);
    expect(manifest).toEqual(["extensionName", "extensionDescription"]);
    expect(keys).toEqual(expect.arrayContaining([...marked, ...manifest]));
    expect(JSON.parse(read("manifest.json")).default_locale).toBe("en");
  });

  it("has every key that the popup's scripts ask for", () => {
    for (const file of ["popup.js", "pair.js", "states.js", "area.js", "server.js"]) {
      const source = read(file);
      const literal = [...source.matchAll(/\bgetMessage\("(\w+)"/g)].map((match) => match[1]!);
      // The one other call fills the markup, whose keys are checked above.
      const other = source.match(/\bgetMessage\((?!"|node\.dataset\.i18n)/g);
      expect(other, file).toBeNull();
      for (const key of literal) expect(keys, `${file}: ${key}`).toContain(key);
    }
  });
});

describe("the popup in German", () => {
  let doc: Document;

  async function open(extracted: unknown, list: unknown[] = [], post?: () => Promise<Response>, url = PAGE) {
    vi.resetModules();
    doc = new JSDOM(read("popup.html")).window.document;
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("fetch", async (target: string, init: RequestInit = {}) => {
      if (init.method === "POST") return post ? post() : reply(201, { created: true, id: "abc-1", analysis: { score: 72, monthlyTotal: 1623 } });
      return reply(200, target.endsWith("/assumptions") ? { assumptions: { monthlyBudgetEur: 1650 } } : list);
    });
    vi.stubGlobal("chrome", {
      i18n: i18n("de"),
      storage: {
        sync: { get: async () => ({ apiUrl: "https://desk.example.home", ingestToken: "secret" }), set: async () => {} },
        local: { get: async () => ({ updateCheck: { checkedAt: Date.now(), tag: "v0.0.1" } }) },
      },
      runtime: { getManifest: () => ({ version: "0.0.1" }) },
      tabs: { query: async () => [{ id: 1, url }], sendMessage: async () => extracted },
      scripting: { executeScript: async () => [{ result: extracted }] },
    });
    await import("../../extension/popup.js");
    await vi.waitFor(() => expect(text("#status")).not.toBe("Seite wird gelesen…"));
  }

  // Intl puts a non-breaking space before the euro sign.
  const text = (selector: string) => doc.querySelector(selector)!.textContent.replace(/\u00a0/g, " ");
  const press = () => doc.querySelector<HTMLButtonElement>("#send")!.click();

  afterEach(() => vi.unstubAllGlobals());

  it("is ready", async () => {
    await open({ ok: true, listing: LISTING });
    expect(doc.documentElement.lang).toBe("de");
    expect(text("#meta")).toBe("Kauf · 289.000 € · 78,5 m² · 3 Zimmer");
    expect(text("#found")).toBe("Nicht erkannt: Energie.");
    expect(text("#send")).toBe("Zur Merkliste hinzufügen");
    expect(text("#manual summary")).toBe("Adresse, Token und Optionen");
  });

  it("is saved", async () => {
    await open({ ok: true, listing: LISTING });
    press();
    await vi.waitFor(() => expect(text("#status")).toBe("✓ Gespeichert. Bewertung 72 · 1.623 € monatlich · 27 € unter deinem Limit"));
    expect(text("#open")).toBe("In DuomoGrid öffnen");
  });

  it("was saved before at another price", async () => {
    await open({ ok: true, listing: LISTING }, [STORED]);
    await vi.waitFor(() => expect(text("#send")).toBe("Aktualisieren"));
    expect(text("#status")).toBe("Seit dem 7. November 2020 auf der Merkliste. Der Preis ist jetzt 289.000 €, vorher waren es 299.000 €.");
  });

  it("is not an exposé", async () => {
    await open({ ok: false }, [], undefined, "https://www.immobilienscout24.de/Suche");
    expect(text("#status")).toContain("Auf dieser Seite gibt es nichts zu speichern.");
    expect(text("#status")).toContain("Ergebnislisten und Karten können nicht gespeichert werden.");
  });

  it("cannot reach the server", async () => {
    await open({ ok: true, listing: LISTING }, [], () => Promise.reject(new TypeError("offline")));
    press();
    await vi.waitFor(() => expect(text("#status")).toBe("Der eigene Server ist nicht erreichbar. Es wurde nichts gespeichert."));
    expect(text("#send")).toBe("Erneut versuchen");
    expect(text("#check")).toBe("Adresse und Token prüfen");
  });
});
