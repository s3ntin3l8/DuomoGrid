import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { listingEvents } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };
type App = Awaited<ReturnType<typeof buildApp>>;

async function save(app: App, externalId: string, extra: Record<string, unknown> = {}): Promise<string> {
  const saved = await app.inject({
    method: "POST",
    url: "/listings",
    headers,
    payload: {
      v: 1,
      source: "manual",
      externalId,
      sourceUrl: `https://example.org/expose/${externalId}`,
      title: `Haus ${externalId}`,
      priceEur: 300000,
      livingAreaM2: 100,
      city: "Leipzig",
      ...extra,
    },
  });
  return saved.json().id;
}

async function call(app: App, name: string, args: Record<string, unknown>) {
  const res = await app.inject({
    method: "POST",
    url: "/mcp",
    headers,
    payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  const { content, isError } = res.json().result;
  return { isError: isError as boolean, result: JSON.parse(content[0].text) };
}

describe("MCP viewings and deadlines", () => {
  let app: App;
  let id: string;
  const stored = () => app.db.select().from(listingEvents).all().filter((event) => event.listingId === id);

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
    id = await save(app, `events-${Math.random()}`);
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
    delete process.env.DEMO_NOW;
  });

  const viewing = { kind: "viewing", date: "2027-01-09", time: "14:00", durationMinutes: 30 };

  it("adds an entry at the Berlin time and changes parts of it", async () => {
    const added = await call(app, "add_event", { listingId: id, ...viewing });
    expect(added.isError).toBe(false);
    expect(stored()).toMatchObject([{ startsAt: "2027-01-09T13:00:00.000Z", allDay: false, durationMinutes: 30 }]);

    const changed = await call(app, "update_event", { listingId: id, eventId: added.result.id, time: "15:30" });
    expect(changed.result).toMatchObject({ date: "2027-01-09", time: "15:30", durationMinutes: 30 });
    expect(stored()).toMatchObject([{ startsAt: "2027-01-09T14:30:00.000Z" }]);
  });

  it("stores nothing for a refused entry", async () => {
    const refused = await call(app, "add_event", { listingId: id, kind: "viewing", date: "2027-03-28", time: "02:30" });
    expect(refused.isError).toBe(true);
    expect(refused.result.error).toMatch(/does not exist/);
    expect((await call(app, "add_event", { listingId: "nope", ...viewing })).result.error).toMatch(/not found/);
    expect((await call(app, "add_event", { listingId: id, eventId: "x", ...viewing })).isError).toBe(true);
    expect(stored()).toEqual([]);
  });

  it("does not change another listing's entry", async () => {
    const added = await call(app, "add_event", { listingId: id, ...viewing });
    const other = await save(app, `events-other-${Math.random()}`);
    const refused = await call(app, "update_event", { listingId: other, eventId: added.result.id, note: "x" });
    expect(refused.result.error).toBe("Event not found.");
    expect(stored()).toMatchObject([{ note: "" }]);
  });

  it("lists from today in Berlin, portal deadlines included, which cannot be changed", async () => {
    const rental = await save(app, `events-rent-${Math.random()}`, { offer: "rent", priceEur: 900, applicationDeadline: "2027-01-15" });
    await call(app, "add_event", { listingId: id, ...viewing });
    await call(app, "add_event", { listingId: id, kind: "other", date: "2027-01-07" });
    // 23:30 UTC on the 7th is already the 8th in Berlin.
    process.env.DEMO_NOW = "2027-01-07T23:30:00.000Z";
    const mine = async (args: Record<string, unknown>) =>
      (await call(app, "list_events", args)).result.events.filter((event: { listingId: string }) => [id, rental].includes(event.listingId));

    expect(await mine({})).toMatchObject([
      { listingId: id, date: "2027-01-09", time: "14:00" },
      { listingId: rental, origin: "portal", date: "2027-01-15", time: null },
    ]);
    expect(await mine({ from: "2027-01-07" })).toHaveLength(3);
    expect((await call(app, "list_events", { from: "soon" })).isError).toBe(true);

    const refused = await call(app, "update_event", { listingId: rental, eventId: `portal-deadline-${rental}`, date: "2027-02-01" });
    expect(refused.result.error).toMatch(/comes from the listing/);
  });

  it("names the three tools and not propose_event", async () => {
    const list = await app.inject({ method: "POST", url: "/mcp", headers, payload: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
    const names = list.json().result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(expect.arrayContaining(["list_events", "add_event", "update_event"]));
    expect(names).not.toContain("propose_event");
    const refused = await call(app, "propose_event", { listingId: id, event: viewing, source: "user", note: "" });
    expect(refused.isError).toBe(true);
    expect(refused.result.error).toContain("Unknown tool");
    expect(stored()).toEqual([]);
  });
});
