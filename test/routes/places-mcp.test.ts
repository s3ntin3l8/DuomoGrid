import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";

describe("places in the agent tools", () => {
  afterEach(() => {
    delete process.env.INGEST_TOKEN;
    delete process.env.AI_PROVIDER;
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
    vi.unstubAllGlobals();
  });

  it("answers an extraction after reading the listing with its distances", async () => {
    process.env.INGEST_TOKEN = "test-token";
    process.env.AI_PROVIDER = "anthropic";
    process.env.AI_API_KEY = ["test", "key", "1234"].join("-"); // pragma: allowlist secret
    process.env.AI_MODEL = "test-model";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ content: [{ type: "text", text: "{}" }] })));
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const saved = await app.inject({
      method: "POST",
      url: "/listings",
      headers,
      payload: { source: "manual", sourceUrl: "https://example.com/places-mcp", title: "Home", offer: "buy", priceEur: 1, description: "Sanierung 2020" },
    });
    const id = saved.json().id as string;

    const res = await app.inject({
      method: "POST",
      url: "/mcp",
      headers,
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "extract_listing_description", arguments: { id } } },
    });
    expect(res.json().result.content[0].text).toContain("descriptionFindings");
    await app.close();
  });
});
