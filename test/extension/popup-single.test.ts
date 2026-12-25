import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import { i18n } from "./i18n-stub.js";

const PAGE = "https://www.immobilienscout24.de/expose/1";
const LISTING = { source: "immoscout24", externalId: "1", title: "A home", priceEur: 1, livingAreaM2: 50, energyClass: "B" };
const html = fs.readFileSync(new URL("../../extension/popup.html", import.meta.url), "utf8");

const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe("the popup on a single listing", () => {
  let doc: Document;
  let fetched: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.resetModules();
    doc = new JSDOM(html).window.document;
    // The popup first asks whether this listing is saved already.
    fetched = vi.fn().mockResolvedValue(reply(200, []));
    vi.stubGlobal("document", doc);
    vi.stubGlobal("fetch", fetched);
    vi.stubGlobal("chrome", {
      i18n: i18n(),
      storage: {
        sync: { get: async () => ({ apiUrl: "https://desk.example", ingestToken: "secret" }), set: async () => {} },
        local: { get: async () => ({ updateCheck: { checkedAt: Date.now(), tag: "v0.0.1" } }) },
      },
      runtime: { getManifest: () => ({ version: "0.0.1" }) },
      tabs: {
        query: async () => [{ id: 1, url: PAGE }],
        sendMessage: async () => ({ ok: true, listing: LISTING }),
      },
    });
    await import("../../extension/popup.js");
    await vi.waitFor(() => expect(doc.querySelector<HTMLButtonElement>("#send")!.disabled).toBe(false));
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["201", () => Promise.resolve(reply(201, { created: true })), "✓ Saved. "],
    ["200", () => Promise.resolve(reply(200, { created: false })), "✓ Updated. "],
    ["422", () => Promise.resolve(reply(422, { error: "Refused for a reason." })), "Refused for a reason. Nothing was saved."],
    ["401", () => Promise.resolve(reply(401)), "The server rejected the listing (401). Nothing was saved."],
    ["an unreachable server", () => Promise.reject(new TypeError("offline")), "Could not reach your server. Nothing was saved."],
  ])("reports %s", async (_name, answer, message) => {
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(1));
    fetched.mockClear();
    fetched.mockImplementation(answer);
    doc.querySelector<HTMLButtonElement>("#send")!.click();
    await vi.waitFor(() => expect(doc.querySelector("#status")!.textContent).toBe(message));
    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://desk.example/listings");
    expect(init.headers).toMatchObject({ authorization: "Bearer secret" });
    expect(JSON.parse(init.body as string)).toEqual(LISTING);
  });
});
