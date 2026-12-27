import fs from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Handle = (listing: unknown, api: unknown, send: unknown, now: () => number) => Promise<{ status: string; code?: number }>;
type Globals = typeof globalThis & { duomoHandleSeen: Handle; duomoHandleGone: Handle; duomoResetSeen: () => void };

const on = { apiUrl: "http://nas.local:3000/", ingestToken: "secret-token", autoUpdate: true };
const identity = { source: "immobilienscout24", externalId: "1", sourceUrl: "https://www.immobilienscout24.de/expose/1" };

function chromeWith(settings: Record<string, unknown>) {
  const session: Record<string, unknown> = {};
  return {
    storage: {
      sync: { get: async () => settings },
      session: {
        get: async (key: string) => (key in session ? { [key]: session[key] } : {}),
        set: async (values: Record<string, unknown>) => void Object.assign(session, values),
      },
    },
  };
}

describe("reporting a gone listing from the background worker", () => {
  const globals = globalThis as Globals;
  const now = () => 1_000_000;
  beforeAll(async () => {
    await import("../../extension/background.js");
  });
  beforeEach(() => globals.duomoResetSeen());

  it("sends nothing when auto-update is off", async () => {
    const send = vi.fn();
    expect(await globals.duomoHandleGone(identity, chromeWith({ ...on, autoUpdate: false }), send, now)).toEqual({ status: "off" });
    expect(send).not.toHaveBeenCalled();
  });

  it("posts the identity to /listings/offline with the token, once per window", async () => {
    const send = vi.fn(async () => ({ status: 204, ok: true }));
    const api = chromeWith(on);
    expect(await globals.duomoHandleGone(identity, api, send, now)).toEqual({ status: "reported" });
    expect(await globals.duomoHandleGone(identity, api, send, now)).toEqual({ status: "throttled" });
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://nas.local:3000/listings/offline");
    expect(init.headers).toMatchObject({ authorization: "Bearer secret-token" });
    expect(JSON.parse(init.body as string)).toEqual(identity);
  });

  it("is not swallowed by a recent price check of the same listing", async () => {
    const send = vi.fn(async () => ({ status: 200, ok: true }));
    const api = chromeWith(on);
    expect((await globals.duomoHandleSeen(identity, api, send, now)).status).toBe("updated");
    expect((await globals.duomoHandleGone(identity, api, send, now)).status).toBe("reported");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("tries again after a report that failed", async () => {
    const api = chromeWith(on);
    const down = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await globals.duomoHandleGone(identity, api, down, now)).toEqual({ status: "unreachable" });
    const refused = vi.fn(async () => ({ status: 401, ok: false }));
    expect(await globals.duomoHandleGone(identity, api, refused, now)).toEqual({ status: "rejected", code: 401 });
    const fine = vi.fn(async () => ({ status: 204, ok: true }));
    expect(await globals.duomoHandleGone(identity, api, fine, now)).toEqual({ status: "reported" });
  });

  it("answers the content script's DUOMO_GONE message with the report's outcome", async () => {
    let listener: (message: unknown, sender: unknown, sendResponse: (value: unknown) => void) => unknown = () => undefined;
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("chrome", { ...chromeWith(on), runtime: { onMessage: { addListener: (added: typeof listener) => (listener = added) } } });
    vi.stubGlobal("fetch", send);
    try {
      vi.resetModules();
      await import("../../extension/background.js");
      const answer = await new Promise((resolve) => {
        expect(listener({ type: "DUOMO_GONE", listing: identity }, {}, resolve)).toBe(true);
      });
      expect(answer).toEqual({ status: "reported" });
      expect(send).toHaveBeenCalledWith("http://nas.local:3000/listings/offline", expect.objectContaining({ method: "POST" }));
      expect(listener({ type: "OTHER" }, {}, () => {})).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is what the content script sends for a gone page, after the auto-update check", () => {
    const content = fs.readFileSync(new URL("../../extension/content.js", import.meta.url), "utf8");
    const guard = content.indexOf("if (!autoUpdate) return;");
    expect(content.indexOf('type: "DUOMO_GONE"')).toBeGreaterThan(guard);
  });
});
