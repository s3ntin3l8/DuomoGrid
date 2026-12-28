import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { checklistItems } from "../../src/db/schema.js";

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

async function save(app: App): Promise<string> {
  const externalId = crypto.randomUUID();
  const payload = {
    v: 1, source: "manual", externalId, sourceUrl: `https://example.org/expose/${externalId}`,
    title: "House to view", priceEur: 300000, livingAreaM2: 100, city: "Leipzig", propertyType: "house",
  };
  return (await app.inject({ method: "POST", url: "/listings", headers, payload })).json().id;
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
    payload: { messages: [{ role: "user", content: "The cellar wall is damp" }], ...scope },
  });
  const sent = spy.mock.calls.map((call) => JSON.parse(String(call[1]?.body)));
  spy.mockRestore();
  expect(res.statusCode).toBe(200);
  return { body: res.json(), sent };
}

function propose(id: string, answers: Record<string, unknown>[], add: Record<string, unknown>[] = []): Call {
  const entries = [...answers.map((answer) => answer.key ?? answer.id), ...add.map((entry) => entry.text)];
  return { name: "propose_checklist", args: { id, answers, add, sources: entries.map((entry) => ({ entry, source: "user", note: "said so" })) } };
}

describe("POST /ai/chat checklist proposals", () => {
  let app: App;
  let id: string;
  const table = () => app.db.select().from(checklistItems).all();
  const patch = (body: object, listing = id) => app.inject({ method: "PATCH", url: `/listings/${listing}/checklist`, headers, payload: body });

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    process.env.AI_API_KEY = "demo"; // pragma: allowlist secret
    app = await buildApp();
    await app.inject({ method: "PUT", url: "/ai/settings", headers, payload: { provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "m" } });
    id = await save(app);
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
    delete process.env.AI_API_KEY;
    vi.restoreAllMocks();
  });

  it("merges the calls into one proposal per listing, without writing", async () => {
    const own = (await patch({ answers: [{ key: "house.roof", note: "Old" }], add: [{ text: "Hall" }] })).json().added[0] as string;
    const before = table();
    const { body, sent } = await ask(
      app,
      [
        [{ name: "get_checklist", args: { id } }],
        [propose(id, [{ key: "house.cellar_walls", note: "Damp" }, { key: "house.roof", state: "ok" }], [{ text: "Gate" }])],
        [propose(id, [{ key: "house.cellar_walls", state: "problem" }, { id: own, note: "2 m" }], [{ text: "Gate", note: "rusty" }])],
      ],
      { listingId: id },
    );
    const sourced = { source: "user", note: "said so" };
    expect(body.proposals).toEqual([]);
    expect(body.eventProposals).toEqual([]);
    expect(body.checklistProposals).toEqual([
      {
        id: expect.any(String),
        listingId: id,
        title: "House to view",
        answers: [
          { key: "house.cellar_walls", itemId: null, text: "Cellar walls", before: { state: "open", note: "" }, after: { state: "problem", note: "Damp" }, ...sourced },
          { key: "house.roof", itemId: expect.any(String), text: "Roof", before: { state: "open", note: "Old" }, after: { state: "ok", note: "Old" }, ...sourced },
          { key: null, itemId: own, text: "Hall", before: { state: "open", note: "" }, after: { state: "open", note: "2 m" }, ...sourced },
        ],
        add: [{ text: "Gate", state: "open", note: "rusty", source: "user", sourceNote: "said so" }],
      },
    ]);
    expect(table()).toEqual(before);
    expect(sent[0].messages[0].content).toContain('call "propose_checklist"');
    const tools = sent[0].tools.map((tool: { function: { name: string } }) => tool.function.name);
    expect(tools).toEqual(expect.arrayContaining(["get_checklist", "propose_checklist"]));
    expect(tools).not.toContain("update_checklist");
  });

  it("answers an empty list when nothing is proposed or nothing would change", async () => {
    await patch({ answers: [{ key: "house.roof", state: "ok" }] });
    expect((await ask(app, [], { listingId: id })).body.checklistProposals).toEqual([]);
    const same = await ask(app, [[propose(id, [{ key: "house.roof", state: "ok" }])]], { listingId: id });
    expect(same.body.checklistProposals).toEqual([]);
    expect(JSON.parse(same.sent[1].messages.at(-1).content).note).toMatch(/Nothing would change/);
    const back = await ask(app, [[propose(id, [{ key: "house.roof", state: "problem" }])], [propose(id, [{ key: "house.roof", state: "ok" }])]], { listingId: id });
    expect(back.body.checklistProposals).toEqual([]);
  });

  it("refuses a foreign listing, another listing's entry and a missing or bad source", async () => {
    const other = await save(app);
    const foreign = (await patch({ add: [{ text: "Elsewhere" }] }, other)).json().added[0] as string;
    const before = table();
    const roof = { key: "house.roof", state: "ok" };
    const source = { entry: "house.roof", source: "user", note: "said so" };
    const raw = (args: object): Call => ({ name: "propose_checklist", args: { id, answers: [roof], sources: [source], ...args } });
    const cases: [Call, Record<string, unknown>, RegExp][] = [
      [propose(other, [roof]), { listingIds: [id] }, /not part of this conversation/],
      [propose(id, [roof, { id: foreign, state: "ok" }]), { listingId: id }, /no checklist entry/],
      [raw({ sources: [] }), { listingId: id }, /house\.roof has no source/],
      [raw({ sources: [{ ...source, entry: " " }] }), { listingId: id }, /needs an entry/],
      [raw({ add: [{ text: "Gate" }] }), { listingId: id }, /"Gate" has no source/],
      [raw({ sources: [{ ...source, source: "guess" }] }), { listingId: id }, /must be one of/],
      [raw({ sources: [{ ...source, note: "x".repeat(201) }] }), { listingId: id }, /1 to 200/],
      [raw({ sources: [{ entry: "house.roof", source: "user" }] }), { listingId: id }, /1 to 200/],
      [raw({ remove: [foreign] }), { listingId: id }, /Unknown field "remove"/],
    ];
    for (const [call, scope, error] of cases) {
      const { body, sent } = await ask(app, [[call]], scope);
      expect(body.checklistProposals).toEqual([]);
      expect(JSON.parse(sent[1].messages.at(-1).content).error).toMatch(error);
    }
    expect(table()).toEqual(before);

    const any = await ask(app, [[propose(other, [roof])]], {});
    expect(any.body.checklistProposals).toHaveLength(1);
  });

  it("blocks update_checklist", async () => {
    const before = table();
    const { body } = await ask(app, [[{ name: "update_checklist", args: { id, answers: [{ key: "house.roof", state: "ok" }] } }]], { listingId: id });
    expect(body.toolCalls.map((call: { summary: string }) => call.summary)).toEqual(["Blocked write tool update_checklist"]);
    expect(table()).toEqual(before);
  });
});
