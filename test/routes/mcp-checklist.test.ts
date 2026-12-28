import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { checklistItems } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };
type App = Awaited<ReturnType<typeof buildApp>>;

describe("MCP checklist tools", () => {
  let app: App;
  let id: string;
  const rpc = async (method: string, params: object) =>
    (await app.inject({ method: "POST", url: "/mcp", headers, payload: { jsonrpc: "2.0", id: 1, method, params } })).json().result;
  const call = async (name: string, args: object) => {
    const result = await rpc("tools/call", { name, arguments: args });
    return { isError: result.isError as boolean, value: JSON.parse(result.content[0].text) };
  };

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
    const externalId = crypto.randomUUID();
    const payload = {
      v: 1, source: "manual", externalId, sourceUrl: `https://example.org/expose/${externalId}`,
      title: "House to view", priceEur: 300000, livingAreaM2: 100, city: "Leipzig", propertyType: "house",
    };
    id = (await app.inject({ method: "POST", url: "/listings", headers, payload })).json().id;
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
  });

  it("lists the read and write tool, and not the chat's", async () => {
    const names = (await rpc("tools/list", {})).tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(expect.arrayContaining(["get_checklist", "update_checklist"]));
    expect(names).not.toContain("propose_checklist");
    const proposed = await call("propose_checklist", { id, answers: [{ key: "house.roof", state: "ok" }], sources: [] });
    expect(proposed.isError).toBe(true);
    expect(app.db.select().from(checklistItems).all().filter((row) => row.listingId === id)).toEqual([]);
  });

  it("writes what the route then answers, and get_checklist reads it", async () => {
    const written = await call("update_checklist", { id, answers: [{ key: "house.roof", state: "ok", note: "Redone in 2015" }], add: [{ text: "Gate" }] });
    expect(written.isError).toBe(false);
    expect(written.value.added).toHaveLength(1);
    const items = (await app.inject({ method: "GET", url: `/listings/${id}/checklist`, headers })).json().items;
    expect(items.find((item: { key: string }) => item.key === "house.roof")).toMatchObject({ state: "ok", note: "Redone in 2015" });
    expect((await call("get_checklist", { id })).value.items).toEqual(items);
  });

  it("refuses remove, an unknown key and an unknown listing", async () => {
    const added = (await call("update_checklist", { id, add: [{ text: "Gate" }] })).value.added[0];
    const removal = await call("update_checklist", { id, remove: [added] });
    expect(removal.value.error).toContain("remove");
    const bad = await call("update_checklist", { id, answers: [{ key: "house.moat", state: "ok" }] });
    expect(bad).toMatchObject({ isError: true, value: { error: 'Unknown checklist key "house.moat".' } });
    expect((await call("get_checklist", { id: "nope" })).isError).toBe(true);
  });
});
