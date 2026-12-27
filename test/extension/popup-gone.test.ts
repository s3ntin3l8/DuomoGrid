import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import { i18n } from "./i18n-stub.js";

const PAGE = "https://www.immobilienscout24.de/expose/1";
const IDENTITY = { source: "immobilienscout24", externalId: "1", sourceUrl: PAGE };
const html = fs.readFileSync(new URL("../../extension/popup.html", import.meta.url), "utf8");
const SAVED = [{ id: "a1", listing: { source: "immobilienscout24", externalId: "1" } }];

describe("the popup on a gone listing", () => {
  let doc: Document;
  let rows: unknown[];
  let report: () => Promise<Response>;
  let posted: { url: string; body: unknown }[];
  let listFails: boolean;

  async function open() {
    await import("../../extension/popup.js");
    await vi.waitFor(() => expect(status()).toContain("No longer online"));
  }
  const status = () => doc.querySelector("#status")!.textContent ?? "";
  const send = () => doc.querySelector<HTMLButtonElement>("#send")!;

  beforeEach(() => {
    vi.resetModules();
    doc = new JSDOM(html).window.document;
    rows = SAVED;
    posted = [];
    listFails = false;
    report = async () => new Response(null, { status: 204 });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method !== "POST") {
        if (listFails) throw new TypeError("offline");
        return new Response(JSON.stringify(rows));
      }
      posted.push({ url, body: JSON.parse(init.body as string) });
      return report();
    });
    vi.stubGlobal("chrome", {
      i18n: i18n(),
      storage: {
        sync: { get: async () => ({ apiUrl: "https://desk.example", ingestToken: "secret" }), set: async () => {} },
        local: { get: async () => ({ updateCheck: { checkedAt: Date.now(), tag: "v0.0.1" } }) },
      },
      runtime: { getManifest: () => ({ version: "0.0.1" }) },
      tabs: {
        query: async () => [{ id: 1, url: PAGE }],
        sendMessage: async () => ({ ok: false, offline: true, reason: "gone", ...IDENTITY }),
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("sends nothing until the button is pressed, then reports the identity", async () => {
    await open();
    await vi.waitFor(() => expect(doc.querySelector<HTMLButtonElement>("#open")!.hidden).toBe(false));
    expect(send().textContent).toBe("Mark it as offline");
    expect(posted).toEqual([]);
    send().click();
    await vi.waitFor(() => expect(status()).toContain("Marked as offline on your shortlist."));
    expect(posted).toEqual([{ url: "https://desk.example/listings/offline", body: IDENTITY }]);
    expect(send().hidden).toBe(true);
  });

  it("says when the listing is not saved, and offers nothing to send", async () => {
    rows = [];
    await open();
    await vi.waitFor(() => expect(status()).toContain("This listing is not on your shortlist."));
    expect(send().hidden).toBe(true);
    expect(posted).toEqual([]);
  });

  it("reports without claiming a mark when the saved listings cannot be read", async () => {
    listFails = true;
    await open();
    expect(send().hidden).toBe(false);
    send().click();
    await vi.waitFor(() => expect(status()).toContain("✓ Reported to your server."));
    expect(status()).not.toContain("Marked as offline");
    expect(status()).not.toContain("not on your shortlist");
    expect(posted).toHaveLength(1);
  });

  it.each([
    ["a refused report", async () => new Response(null, { status: 401 }), "The server rejected the report (401). Nothing was reported."],
    ["an unreachable server", () => Promise.reject(new TypeError("offline")), "Could not reach your server. Nothing was reported."],
  ])("shows %s as failed and lets it be sent again", async (_name, answer, message) => {
    report = answer;
    await open();
    send().click();
    await vi.waitFor(() => expect(status()).toBe(message));
    report = async () => new Response(null, { status: 204 });
    send().click();
    await vi.waitFor(() => expect(status()).toContain("Marked as offline"));
    expect(posted).toHaveLength(2);
  });

  it("asks the other server again when the address changes, still without sending", async () => {
    await open();
    await vi.waitFor(() => expect(doc.querySelector<HTMLButtonElement>("#open")!.hidden).toBe(false));
    rows = [];
    const url = doc.querySelector<HTMLInputElement>("#url")!;
    url.value = "https://other.example";
    url.dispatchEvent(new doc.defaultView!.Event("change"));
    await vi.waitFor(() => expect(status()).toContain("This listing is not on your shortlist."));
    expect(posted).toEqual([]);
  });
});
