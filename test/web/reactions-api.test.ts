import { afterEach, describe, expect, it, vi } from "vitest";
import { addComment, removeComment, saveComment, saveReaction } from "../../web/src/api";

describe("reaction and comment client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls each route with its method and body", async () => {
    const calls = [
      { run: () => saveReaction("t", "l", "like", "p1"), path: "/listings/l/reaction", method: "PUT", body: '{"value":"like"}' },
      { run: () => saveReaction("t", "l", null, "p1"), path: "/listings/l/reaction", method: "PUT", body: '{"value":null}' },
      { run: () => addComment("t", "l", "Nice", "p1"), path: "/listings/l/comments", method: "POST", body: '{"body":"Nice"}' },
      { run: () => saveComment("t", "l", "c", "Loud", "p1"), path: "/listings/l/comments/c", method: "PATCH", body: '{"body":"Loud"}' },
      { run: () => removeComment("t", "l", "c", "p1"), path: "/listings/l/comments/c", method: "DELETE", body: undefined },
    ];
    for (const { run, path, method, body } of calls) {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
      vi.stubGlobal("fetch", fetchMock);
      await expect(run()).resolves.toEqual({ ok: true });
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(path);
      expect(init.method).toBe(method);
      expect(init.body).toBe(body);
    }
  });
});
