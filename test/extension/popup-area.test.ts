import fs from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import { i18n } from "./i18n-stub.js";

type ExtractGlobals = typeof globalThis & { duomoExtractArea: (doc: unknown, href: string) => unknown };

const AREA = "https://www.baupilot.com/beispieldorf/am-musterhang";
const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe("the popup on a development area", () => {
  let doc: Document;
  let fetched: ReturnType<typeof vi.fn>;
  let found: unknown;

  beforeAll(async () => {
    await import("../../extension/extract.js");
    found = (globalThis as ExtractGlobals).duomoExtractArea(
      new JSDOM(read("./fixtures/synthetic-baupilot-area.html")).window.document,
      AREA,
    );
  });

  beforeEach(async () => {
    vi.resetModules();
    doc = new JSDOM(read("../../extension/popup.html")).window.document;
    fetched = vi.fn();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("fetch", fetched);
    vi.stubGlobal("chrome", {
      i18n: i18n(),
      storage: {
        sync: { get: async () => ({ apiUrl: "https://desk.example", ingestToken: "secret" }), set: async () => {} },
        local: { get: async () => ({ updateCheck: { checkedAt: Date.now(), tag: "v0.0.1" } }) },
      },
      runtime: { getManifest: () => ({ version: "0.0.1" }) },
      tabs: { query: async () => [{ id: 1, url: AREA }] },
      scripting: { executeScript: async ({ func }: { func?: unknown }) => [{ result: func ? found : undefined }] },
    });
    await import("../../extension/popup.js");
    await vi.waitFor(() => expect(button().disabled).toBe(false));
  });

  afterEach(() => vi.unstubAllGlobals());

  const button = () => doc.querySelector<HTMLButtonElement>("#send")!;
  const status = () => doc.querySelector("#status")!.textContent;
  const boxes = () => Array.from(doc.querySelectorAll<HTMLInputElement>("#plots-list input"));
  const sent = () => fetched.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string).externalId);

  async function press(expected: RegExp) {
    button().click();
    await vi.waitFor(() => expect(status()).toMatch(expected));
  }

  it("lists the available plots, all ticked, and reads nothing by itself", () => {
    expect(doc.querySelector("#plots-title")!.textContent).toBe("Baugebiet '„Am Musterhang“'");
    expect(doc.querySelector("#plots-skipped")!.textContent).toContain("2 reserved, sold");
    expect(doc.querySelector("#plots-list")!.textContent).toContain("GR99001 · 499 m² · €102,315");
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(button().textContent).toBe("Save 3 plots");
    expect(fetched).not.toHaveBeenCalled();
  });

  it("sends only the ticked plots, one after another, to the paired server", async () => {
    let open = 0;
    fetched.mockImplementation(async () => {
      expect(++open).toBe(1);
      await Promise.resolve();
      open -= 1;
      return reply(201, { created: true });
    });
    boxes()[1]!.click();
    expect(button().textContent).toBe("Save 2 plots");
    await press(/^2 saved, 0 updated\.$/);
    expect(sent()).toEqual(["GR99001", "GR99005"]);
    for (const [url, init] of fetched.mock.calls) {
      expect(url).toBe("https://desk.example/listings");
      expect((init as RequestInit).headers).toMatchObject({ authorization: "Bearer secret" });
    }
  });

  it("keeps a failed plot ticked with its error and sends only that one again", async () => {
    fetched
      .mockResolvedValueOnce(reply(201, { created: true }))
      .mockResolvedValueOnce(reply(422, { error: "Refused for a reason." }))
      .mockResolvedValueOnce(reply(200, { created: false }))
      .mockResolvedValueOnce(reply(201, { created: true }));
    await press(/^1 saved, 1 updated, 1 failed\.$/);
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    expect(doc.querySelector("#plots-list small.error")!.textContent).toBe("Refused for a reason.");
    expect(button().textContent).toBe("Save 1 plot");
    await press(/^1 saved, 0 updated\.$/);
    expect(sent()).toEqual(["GR99001", "GR99004", "GR99005", "GR99004"]);
    expect(button().disabled).toBe(true);
  });

  it.each([
    ["401", () => Promise.resolve(reply(401))],
    ["503", () => Promise.resolve(reply(503))],
    ["an unreachable server", () => Promise.reject(new TypeError("offline"))],
  ])("stops the run on %s", async (_name, answer) => {
    fetched.mockImplementation(answer);
    await press(/Stopped: 0 saved, 0 updated, 1 failed\.$/);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(button().disabled).toBe(false);
  });
});
