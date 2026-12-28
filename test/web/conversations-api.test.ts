import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConversation, loadConversations, removeConversation } from "../../web/src/api";

let sent: { path: string; method: string | undefined; authorization: string | undefined }[];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    sent.push({ path, method: init?.method, authorization: (init?.headers as Record<string, string>).authorization });
    return new Response("{}");
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("the saved conversations calls", () => {
  it("list, read and delete with the token", async () => {
    await loadConversations("tok");
    await loadConversation("tok", "abc");
    await removeConversation("tok", "abc");
    expect(sent).toEqual([
      { path: "/ai/conversations", method: undefined, authorization: "Bearer tok" },
      { path: "/ai/conversations/abc", method: undefined, authorization: "Bearer tok" },
      { path: "/ai/conversations/abc", method: "DELETE", authorization: "Bearer tok" },
    ]);
  });
});
