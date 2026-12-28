import http from "node:http";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { aiConversations, aiMessages, people } from "../../src/db/schema.js";
import { titleOf } from "../../src/services/conversation-store.js";

const bearer = { authorization: "Bearer test-token" };
const MISSING = "00000000-0000-4000-8000-000000000000";

type App = Awaited<ReturnType<typeof buildApp>>;
type Method = "GET" | "POST" | "DELETE";
let app: App;
let ada: string;
let bea: string;
let logs: string[];

const call = (method: Method, url: string, who?: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: { ...bearer, ...(who ? { "x-duomo-person": who } : {}) }, payload });

const addPerson = async (name: string): Promise<string> => (await call("POST", "/people", undefined, { name })).json().id;

const answerOf = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));
/** The provider answers each question with "re: <question>". */
function provider() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const { messages } = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
    return answerOf(`re: ${messages.at(-1)!.content}`);
  });
}

const question = (content: string) => ({ role: "user", content });
const chat = (who: string | undefined, text: string, extra: Record<string, unknown> = {}) =>
  call("POST", "/ai/chat", who, { messages: [question(text)], ...extra });
const start = async (who: string, text: string, extra: Record<string, unknown> = {}): Promise<string> =>
  (await chat(who, text, { conversationId: null, ...extra })).json().conversationId;
const list = async (who?: string) => (await call("GET", "/ai/conversations", who)).json().conversations;
const read = async (who: string, id: string) => (await call("GET", `/ai/conversations/${id}`, who)).json();
const contents = (conversation: { messages: { content: string }[] }) => conversation.messages.map((message) => message.content);
const stored = () => ({
  conversations: app.db.select().from(aiConversations).all().length,
  messages: app.db.select().from(aiMessages).all().length,
});

const save = async (title: string): Promise<string> =>
  (
    await call("POST", "/listings", undefined, {
      v: 1,
      source: "manual",
      sourceUrl: `https://example.invalid/expose/conversation-${title}`,
      title,
      priceEur: 300000,
      livingAreaM2: 80,
      city: "Leipzig",
    })
  ).json().id;

beforeEach(async () => {
  process.env.INGEST_TOKEN = "test-token";
  process.env.AI_API_KEY = "demo"; // pragma: allowlist secret
  logs = [];
  app = await buildApp({ logStream: { write: (line) => void logs.push(line) } });
  app.db.delete(aiMessages).run();
  app.db.delete(aiConversations).run();
  app.db.delete(people).run();
  await app.inject({
    method: "PUT",
    url: "/ai/settings",
    headers: bearer,
    payload: { provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:14b" },
  });
  ada = await addPerson("Ada");
  bea = await addPerson("Bea");
  provider();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  delete process.env.INGEST_TOKEN;
  delete process.env.AI_API_KEY;
});

describe("saving conversations", () => {
  it("saves a new one and continues it in order", async () => {
    const id = await start(ada, "First?");
    expect(id).toEqual(expect.any(String));
    const next = await call("POST", "/ai/chat", ada, {
      conversationId: id,
      messages: [question("First?"), { role: "assistant", content: "re: First?" }, question("Second?")],
    });
    expect(next.json().conversationId).toBe(id);

    const conversation = await read(ada, id);
    expect(conversation).toMatchObject({ id, title: "First?", scope: "portfolio", listings: [] });
    expect(contents(conversation)).toEqual(["First?", "re: First?", "Second?", "re: Second?"]);
    expect(conversation.messages.map((message: { position: number }) => message.position)).toEqual([0, 1, 2, 3]);
    expect(conversation.messages[1]).toMatchObject({ role: "assistant", toolCalls: [], hadProposals: false });
  });

  it("lists the newest change first", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T10:00:00Z") });
    const first = await start(ada, "Older");
    vi.setSystemTime(new Date("2026-01-01T11:00:00Z"));
    const second = await start(ada, "Newer");
    expect((await list(ada)).map((item: { id: string }) => item.id)).toEqual([second, first]);
    vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
    await chat(ada, "Again", { conversationId: first });
    expect((await list(ada)).map((item: { id: string }) => item.id)).toEqual([first, second]);
    vi.useRealTimers();
  });

  it("keeps the tools used and that proposals came, not the proposals", async () => {
    const listing = await save("Proposed");
    const toolCall = {
      name: "propose_listing_update",
      arguments: JSON.stringify({ id: listing, changes: { rooms: 3 }, sources: [{ field: "rooms", source: "user", note: "said so" }] }),
    };
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: null, tool_calls: [{ id: "c", type: "function", function: toolCall }] } }] })))
      .mockResolvedValueOnce(answerOf("Proposed."));
    const res = await chat(ada, "Three rooms", { conversationId: null, listingId: listing });
    expect(res.json().proposals).toHaveLength(1);
    const answer = (await read(ada, res.json().conversationId)).messages[1];
    expect(answer.hadProposals).toBe(true);
    expect(answer.toolCalls).toEqual([{ name: "propose_listing_update", summary: expect.any(String) }]);
  });

  it("saves nothing when the answer fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("down", { status: 500 }));
    expect((await chat(ada, "Hello?", { conversationId: null })).statusCode).toBe(502);
    expect(stored()).toEqual({ conversations: 0, messages: 0 });
  });

  it("saves nothing when the client has gone", async () => {
    let asked = () => {};
    const reached = new Promise<void>((resolve) => (asked = resolve));
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      asked();
      await held;
      return answerOf("Too late.");
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    let closed = () => {};
    const gone = new Promise<void>((resolve) => (closed = resolve));
    app.server.once("connection", (socket) => socket.once("close", () => closed()));
    const request = http.request(`${address}/ai/chat`, {
      method: "POST",
      headers: { ...bearer, "x-duomo-person": ada, "content-type": "application/json" },
    });
    request.on("error", () => {});
    request.end(JSON.stringify({ conversationId: null, messages: [question("Hello?")] }));
    await reached;
    request.destroy();
    await gone;
    answer();
    // What follows the provider's answer is promises and synchronous writes, all done before a timer fires.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(stored()).toEqual({ conversations: 0, messages: 0 });
  });

  it("saves nothing without the field, or without a person", async () => {
    expect((await chat(ada, "No field")).json().conversationId).toBeNull();
    expect((await chat(undefined, "No person", { conversationId: null })).json()).toMatchObject({ reply: "re: No person", conversationId: null });
    expect((await chat(MISSING, "Unknown person", { conversationId: null })).json().conversationId).toBeNull();
    expect(stored()).toEqual({ conversations: 0, messages: 0 });
  });

  it("refuses a conversationId that is no UUID", async () => {
    for (const conversationId of ["nope", 5, ""]) {
      expect((await chat(ada, "Hello?", { conversationId })).statusCode).toBe(400);
    }
  });

  it("returns the answer and logs no text when saving fails", async () => {
    app.db.$client.exec("CREATE TRIGGER no_save BEFORE INSERT ON ai_messages BEGIN SELECT RAISE(ABORT, 'no room'); END");
    try {
      const res = await chat(ada, "SECRET-QUESTION", { conversationId: null });
      expect(res.json()).toMatchObject({ reply: "re: SECRET-QUESTION", conversationId: null });
      expect(stored()).toEqual({ conversations: 0, messages: 0 });
      expect(logs.join("")).toContain("Could not save a conversation.");
      expect(logs.join("")).not.toContain("SECRET-QUESTION");
    } finally {
      app.db.$client.exec("DROP TRIGGER no_save");
    }
  });

  it("keeps every message of two answers saved at the same time", async () => {
    const id = await start(ada, "Start");
    await Promise.all([chat(ada, "One", { conversationId: id }), chat(ada, "Two", { conversationId: id })]);
    const conversation = await read(ada, id);
    expect(conversation.messages.map((message: { position: number }) => message.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(contents(conversation).sort()).toEqual(["One", "Start", "Two", "re: One", "re: Start", "re: Two"]);
  });

  it("cuts the title at a word", () => {
    expect(titleOf("  Is it\n dear? ")).toBe("Is it dear?");
    const word = "abcdefghi ";
    expect(titleOf(word.repeat(12))).toBe(word.repeat(8).trim());
    expect(titleOf(`${"a".repeat(80)} b`)).toBe("a".repeat(80));
    expect(titleOf("a".repeat(100))).toBe("a".repeat(80));
  });
});

describe("whose conversations", () => {
  it("are nobody else's", async () => {
    const id = await start(ada, "Mine");
    const spy = provider();
    spy.mockClear();
    for (const who of [bea, undefined]) {
      expect(await list(who)).toEqual([]);
      expect((await call("GET", `/ai/conversations/${id}`, who)).statusCode).toBe(404);
      expect((await call("DELETE", `/ai/conversations/${id}`, who)).statusCode).toBe(404);
      expect((await chat(who, "Theirs?", { conversationId: id })).statusCode).toBe(404);
    }
    expect((await chat(ada, "Gone?", { conversationId: MISSING })).statusCode).toBe(404);
    expect(spy).not.toHaveBeenCalled();
    expect(contents(await read(ada, id))).toEqual(["Mine", "re: Mine"]);
  });

  it("ignores a person named in the body", async () => {
    await chat(ada, "Mine", { conversationId: null, personId: bea });
    expect(await list(bea)).toEqual([]);
    expect(await list(ada)).toHaveLength(1);
  });

  it("can be deleted by their person", async () => {
    const id = await start(ada, "Mine");
    expect((await call("DELETE", `/ai/conversations/${id}`, ada)).json()).toEqual({ deleted: true });
    expect(stored()).toEqual({ conversations: 0, messages: 0 });
  });

  it("need the token", async () => {
    for (const [method, url] of [["GET", "/ai/conversations"], ["GET", `/ai/conversations/${MISSING}`], ["DELETE", `/ai/conversations/${MISSING}`]] as const) {
      expect((await app.inject({ method, url })).statusCode).toBe(401);
    }
  });

  it("go with their person, and nobody else's do", async () => {
    await start(ada, "Ada's");
    const kept = await start(bea, "Bea's");
    expect((await call("DELETE", `/people/${ada}`)).statusCode).toBe(200);
    expect(app.db.select().from(aiConversations).where(eq(aiConversations.personId, ada)).all()).toEqual([]);
    expect(stored()).toEqual({ conversations: 1, messages: 2 });
    expect(contents(await read(bea, kept))).toEqual(["Bea's", "re: Bea's"]);
  });

  it("stay readable when a listing is deleted", async () => {
    const one = await save("One");
    const two = await save("Two");
    const id = await start(ada, "Which?", { listingIds: [one, two] });
    expect(await read(ada, id)).toMatchObject({ scope: "compare", listings: [{ id: one, title: "One" }, { id: two, title: "Two" }] });
    await call("DELETE", `/listings/${one}`);
    const conversation = await read(ada, id);
    expect(conversation.listings).toEqual([{ id: two, title: "Two" }]);
    expect(contents(conversation)).toEqual(["Which?", "re: Which?"]);
    expect((await list(ada))[0].listings).toEqual([{ id: two, title: "Two" }]);
  });
});
