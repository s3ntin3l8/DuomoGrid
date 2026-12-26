import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";

const headers = { authorization: "Bearer test-token" };
const TITLES = ["Erste Wohnung", "Zweite Wohnung", "Dritte Wohnung", "Vierte Wohnung", "Fuenfte Wohnung"];

/** Saves five listings, asks with the body built from their ids, and returns the answer and the system prompt sent. */
async function chat(scope: (ids: string[]) => Record<string, unknown>) {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  try {
    const ids: string[] = [];
    for (const [index, title] of TITLES.entries()) {
      const saved = await app.inject({
        method: "POST",
        url: "/listings",
        headers,
        payload: {
          v: 1,
          source: "manual",
          externalId: `scope-${index}`,
          sourceUrl: `https://example.org/expose/scope-${index}`,
          title,
          priceEur: 300000,
          livingAreaM2: 70,
          city: "Leipzig",
        },
      });
      ids.push(saved.json().id);
    }
    await app.inject({
      method: "PUT",
      url: "/ai/settings",
      headers,
      payload: { provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:14b" },
    });
    const provider = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] })));
    const response = await app.inject({
      method: "POST",
      url: "/ai/chat",
      headers,
      payload: { messages: [{ role: "user", content: "hi" }], ...scope(ids) },
    });
    const sent = provider.mock.calls[0]?.[1]?.body;
    const system = sent ? (JSON.parse(String(sent)).messages[0].content as string) : null;
    return { status: response.statusCode, system, ids };
  } finally {
    await app.close();
  }
}

describe("POST /ai/chat scope", () => {
  afterEach(() => {
    delete process.env.INGEST_TOKEN;
    vi.restoreAllMocks();
  });

  it("puts each of two listingIds into the context", async () => {
    const { status, system, ids } = await chat((all) => ({ listingIds: [all[0], all[1]] }));
    expect(status).toBe(200);
    expect(system).toContain(`Compared listing context (ID: "${ids[0]}")`);
    expect(system).toContain(`Compared listing context (ID: "${ids[1]}")`);
    expect(system).toContain("Zweite Wohnung");
    expect(system).not.toContain("Dritte Wohnung");
  });

  it("takes four ids", async () => {
    expect((await chat((ids) => ({ listingIds: ids.slice(0, 4) }))).status).toBe(200);
  });

  it.each<[string, (ids: string[]) => unknown]>([
    ["an unknown id", (ids) => [ids[0], "nope"]],
    ["five ids", (ids) => ids],
    ["a number", () => [1]],
    ["no list", (ids) => ids[0]],
  ])("refuses %s without calling the provider", async (_name, listingIds) => {
    const { status, system } = await chat((ids) => ({ listingIds: listingIds(ids) }));
    expect(status).toBe(400);
    expect(system).toBeNull();
  });

  it("takes listingId alone as before", async () => {
    const { status, system, ids } = await chat((all) => ({ listingId: all[2] }));
    expect(status).toBe(200);
    expect(system).toContain(`Active listing context (ID: "${ids[2]}")`);
    expect(system).not.toContain("Compared listing context");
  });
});
