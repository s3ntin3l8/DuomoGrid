import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { listingEvents } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };
type App = Awaited<ReturnType<typeof buildApp>>;
type Call = { name: string; args: Record<string, unknown> };

function response(calls: Call[] | null): Response {
  const message = calls
    ? {
        content: null,
        tool_calls: calls.map((call, i) => ({ id: `c${i}`, type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } })),
      }
    : { content: "done" };
  return new Response(JSON.stringify({ choices: [{ message }] }));
}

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

/** Asks once; the faked model makes each round of calls in turn and then answers. */
async function ask(app: App, rounds: Call[][], scope: Record<string, unknown>) {
  const spy = vi.spyOn(globalThis, "fetch");
  spy.mockReset();
  for (const calls of rounds) spy.mockResolvedValueOnce(response(calls));
  spy.mockResolvedValueOnce(response(null));
  const res = await app.inject({
    method: "POST",
    url: "/ai/chat",
    headers,
    payload: { messages: [{ role: "user", content: "Saturday at 14:00" }], ...scope },
  });
  const sent = spy.mock.calls.map((call) => JSON.parse(String(call[1]?.body)));
  spy.mockRestore();
  expect(res.statusCode).toBe(200);
  return { body: res.json(), sent };
}

const viewing = { kind: "viewing", date: "2027-01-09", time: "14:00", durationMinutes: 30 };

function propose(listingId: string, event: Record<string, unknown>, extra: Record<string, unknown> = {}): Call {
  return { name: "propose_event", args: { listingId, event, source: "user", note: "said so", ...extra } };
}

describe("POST /ai/chat event proposals", () => {
  let app: App;
  let id: string;
  const table = () => app.db.select().from(listingEvents).all();
  const add = async (listingId: string) =>
    (
      await app.inject({
        method: "POST",
        url: `/listings/${listingId}/events`,
        headers,
        payload: { kind: "viewing", startsAt: "2027-01-09T13:00:00.000Z", durationMinutes: 30, note: "Ring twice" },
      })
    ).json().id as string;

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    process.env.AI_API_KEY = "demo"; // pragma: allowlist secret
    // A Monday.
    process.env.DEMO_NOW = "2026-12-28T10:00:00.000Z";
    app = await buildApp();
    await app.inject({ method: "PUT", url: "/ai/settings", headers, payload: { provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "m" } });
    id = await save(app, `event-proposal-${Math.random()}`);
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
    delete process.env.AI_API_KEY;
    delete process.env.DEMO_NOW;
    vi.restoreAllMocks();
  });

  it("proposes a new entry once, without writing, in a body the route takes", async () => {
    const before = table();
    const call = propose(id, viewing);
    const { body, sent } = await ask(app, [[call, call]], { listingId: id });
    expect(body.proposals).toEqual([]);
    expect(body.eventProposals).toEqual([
      {
        id: expect.any(String),
        listingId: id,
        title: expect.stringContaining("Haus "),
        eventId: null,
        before: null,
        after: { kind: "viewing", title: null, startsAt: "2027-01-09T13:00:00.000Z", allDay: false, durationMinutes: 30, note: "" },
        source: "user",
        note: "said so",
      },
    ]);
    expect(table()).toEqual(before);
    expect(sent[0].messages[0].content).toContain("Today is Monday, 2026-12-28 (Europe/Berlin).");
    expect(sent[0].tools.map((tool: { function: { name: string } }) => tool.function.name)).toContain("propose_event");

    const posted = await app.inject({ method: "POST", url: `/listings/${id}/events`, headers, payload: body.eventProposals[0].after });
    expect(posted.statusCode).toBe(201);
  });

  it("answers an empty list when nothing is proposed", async () => {
    const { body } = await ask(app, [], { listingId: id });
    expect(body.eventProposals).toEqual([]);
  });

  it("keeps the later change of an entry and leaves out one that alters nothing", async () => {
    const eventId = await add(id);
    const before = table();
    const change = (event: Record<string, unknown>) => propose(id, event, { eventId });
    const { body } = await ask(app, [[change({ time: "15:00" })], [change({ note: "new" })]], { listingId: id });
    expect(body.eventProposals).toHaveLength(1);
    expect(body.eventProposals[0]).toMatchObject({
      eventId,
      before: { startsAt: "2027-01-09T13:00:00.000Z", note: "Ring twice" },
      after: { startsAt: "2027-01-09T13:00:00.000Z", note: "new" },
    });
    expect(table()).toEqual(before);
    const patched = await app.inject({ method: "PATCH", url: `/listings/${id}/events/${eventId}`, headers, payload: body.eventProposals[0].after });
    expect(patched.statusCode).toBe(200);

    const same = await ask(app, [[change({ time: "14:00" })]], { listingId: id });
    expect(same.body.eventProposals).toEqual([]);
    expect(JSON.parse(same.sent[1].messages.at(-1).content).note).toMatch(/Nothing would change/);
  });

  it("refuses a foreign listing, another listing's entry and a portal deadline", async () => {
    const other = await save(app, `event-other-${Math.random()}`, { offer: "rent", priceEur: 900, applicationDeadline: "2027-01-15" });
    const foreign = await add(other);
    const before = table();
    const cases: [Call, Record<string, unknown>, RegExp][] = [
      [propose(other, viewing), { listingIds: [id] }, /not part of this conversation/],
      [propose(id, { note: "x" }, { eventId: foreign }), { listingId: id }, /Event not found/],
      [propose(other, { date: "2027-02-01" }, { eventId: `portal-deadline-${other}` }), { listingId: other }, /comes from the listing/],
      [propose(id, viewing, { source: "guess" }), { listingId: id }, /source must be/],
      [propose(id, viewing, { note: "x".repeat(201) }), { listingId: id }, /at most 200/],
      [propose(id, { kind: "viewing", date: "2027-03-28", time: "02:30" }), { listingId: id }, /does not exist/],
    ];
    for (const [call, scope, error] of cases) {
      const { body, sent } = await ask(app, [[call]], scope);
      expect(body.eventProposals).toEqual([]);
      expect(JSON.parse(sent[1].messages.at(-1).content).error).toMatch(error);
    }
    expect(table()).toEqual(before);
  });

  it("blocks the write tools", async () => {
    const eventId = await add(id);
    const before = table();
    const { body } = await ask(
      app,
      [[{ name: "add_event", args: { listingId: id, ...viewing } }, { name: "update_event", args: { listingId: id, eventId, note: "x" } }]],
      { listingId: id },
    );
    expect(body.toolCalls.map((call: { summary: string }) => call.summary)).toEqual(["Blocked write tool add_event", "Blocked write tool update_event"]);
    expect(table()).toEqual(before);
  });
});
