import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activateAssumptionSet,
  addAssumptionSet,
  loadAssumptionSets,
  removeAssumptionSet,
  saveAssumptionSet,
} from "../../web/src/api";

function answer(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("assumption set client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls each route with its method and body", async () => {
    const calls = [
      { run: () => loadAssumptionSets("t"), path: "/assumptions/sets", method: undefined, body: undefined },
      { run: () => addAssumptionSet("t", "Plan"), path: "/assumptions/sets", method: "POST", body: '{"name":"Plan"}' },
      { run: () => saveAssumptionSet("t", "a", { fromCurrent: true }), path: "/assumptions/sets/a", method: "PUT", body: '{"fromCurrent":true}' },
      { run: () => activateAssumptionSet("t", "a"), path: "/assumptions/sets/a/activate", method: "POST", body: undefined },
    ];
    for (const { run, path, method, body } of calls) {
      const fetchMock = answer(Response.json({ ok: true }));
      await expect(run()).resolves.toEqual({ ok: true });
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(path);
      expect(init.method).toBe(method);
      expect(init.body).toBe(body);
    }
  });

  it("removes a set, whose 204 answer has no body", async () => {
    const fetchMock = answer(new Response(null, { status: 204 }));
    await expect(removeAssumptionSet("t", "a")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/assumptions/sets/a");
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).method).toBe("DELETE");
  });
});
