import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";

const GERMAN = "Answer in concise German.";
const headers = { authorization: "Bearer test-token" };

async function chat(language?: unknown) {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  try {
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
      payload: { messages: [{ role: "user", content: "hi" }], language },
    });
    const sent = provider.mock.calls[0]?.[1]?.body;
    const system = sent ? (JSON.parse(String(sent)).messages[0].content as string) : null;
    return { status: response.statusCode, system };
  } finally {
    await app.close();
  }
}

describe("POST /ai/chat language", () => {
  afterEach(() => {
    delete process.env.INGEST_TOKEN;
    vi.restoreAllMocks();
  });

  it("asks for German, with the loan terms, for a German desk", async () => {
    const { status, system } = await chat("de");
    expect(status).toBe(200);
    expect(system).toContain(GERMAN);
    expect(system).toContain("Eigenkapital, Sollzins, Tilgung, Kaufnebenkosten");
    expect(system).toContain("quoted listing text as published");
  });

  it.each(["en", undefined])("asks for English when the language is %s", async (language) => {
    const { status, system } = await chat(language);
    expect(status).toBe(200);
    expect(system).toContain("Answer in concise English");
    expect(system).not.toContain(GERMAN);
  });

  it.each(["fr", null])("refuses the language %s without calling the provider", async (language) => {
    expect(await chat(language)).toEqual({ status: 400, system: null });
  });
});
